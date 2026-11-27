import Link from 'next/link';
import '@/components/auth.css';
import { redirect } from 'next/navigation';
import { signupAction } from '../actions';
import { Flash } from '@/components/ui';
import { CaptchaField } from '@/components/captcha-field';
import { getCtx } from '@/lib/session';
import { BRAND } from '@/lib/brand';

export default async function Signup({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  if (await getCtx()) redirect('/');
  const sp = await searchParams;
  return (
    <div className="au">
      <form action={signupAction} className="card w-full max-w-lg space-y-4 shadow-xl">
        <Link href="/" className="text-sm text-slate-500">← صفحه‌ی اصلی</Link>
        <div className="mx-auto mb-3 w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        <h1 className="text-xl font-bold text-brand">ثبت‌نام رایگان — ۱۵ روز آزمایشی</h1>
        <p className="text-sm text-slate-600">پس از ثبت اطلاعات، یک ایمیل تأیید برایتان ارسال می‌شود؛ با کلیک روی لینک آن، حساب موسسه‌ی شما ساخته می‌شود و ۱۵ روز همه‌ی امکانات سامانه‌ی {BRAND.company} را بدون پرداخت امتحان می‌کنید. پس از پایان دوره، ورود تا فعال‌سازی حساب توسط پشتیبانی بسته می‌شود و اطلاعات شما نگهداری می‌شود.</p>
        <Flash sp={sp} />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2"><label className="lbl" htmlFor="firmName">نام موسسه</label><input id="firmName" name="firmName" className="inp" required maxLength={200} /></div>
          <div><label className="lbl" htmlFor="fullName">نام و نام خانوادگی مدیر</label><input id="fullName" name="fullName" className="inp" required maxLength={200} /></div>
          <div><label className="lbl" htmlFor="phone">شماره موبایل</label><input id="phone" name="phone" className="inp" dir="ltr" inputMode="tel" placeholder="09121234567" required /></div>
          <div><label className="lbl" htmlFor="email">ایمیل (لینک تأیید به آن ارسال می‌شود)</label><input id="email" name="email" type="email" className="inp" dir="ltr" autoComplete="email" required /></div>
          <div><label className="lbl" htmlFor="username">نام کاربری (انگلیسی)</label><input id="username" name="username" className="inp" dir="ltr" autoComplete="username" required /></div>
          <div><label className="lbl" htmlFor="password">گذرواژه (حداقل ۸ نویسه)</label><input id="password" name="password" type="password" className="inp" dir="ltr" autoComplete="new-password" required minLength={8} /></div>
          <div><label className="lbl" htmlFor="password2">تکرار گذرواژه</label><input id="password2" name="password2" type="password" className="inp" dir="ltr" autoComplete="new-password" required minLength={8} /></div>
        </div>
        <CaptchaField />
        <button className="btn w-full">ارسال ایمیل تأیید</button>
        <p className="text-sm text-center text-slate-600">قبلاً ثبت‌نام کرده‌اید؟ <Link href="/login" className="text-brand font-semibold hover:underline">ورود</Link></p>
      </form>
    </div>
  );
}

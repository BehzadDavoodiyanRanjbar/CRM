import Link from 'next/link';
import '@/components/auth.css';
import { loginAction } from '../actions';
import { Flash } from '@/components/ui';
import { CaptchaField } from '@/components/captcha-field';
import { BRAND } from '@/lib/brand';

export default async function Login({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="au">
      <form action={loginAction} className="card w-full max-w-sm space-y-4 shadow-xl">
        <Link href="/" className="text-sm text-slate-500">← صفحه‌ی اصلی</Link>
        <div className="mx-auto mb-3 w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        <h1 className="text-xl font-bold text-brand">ورود به سامانه</h1>
        <p className="text-sm text-slate-600">{BRAND.product} — {BRAND.company}</p>
        <Flash sp={sp} />
        <div><label className="lbl" htmlFor="username">نام کاربری</label><input id="username" name="username" className="inp" dir="ltr" autoComplete="username" required /></div>
        <div><label className="lbl" htmlFor="password">گذرواژه</label><input id="password" name="password" type="password" className="inp" dir="ltr" autoComplete="current-password" required /></div>
        <div><label className="lbl" htmlFor="totp">کد ورود دومرحله‌ای <span className="text-slate-400 text-xs">(فقط اگر فعال کرده‌اید)</span></label><input id="totp" name="totp" className="inp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={8} /></div>
        <CaptchaField />
        <button className="btn w-full">ورود</button>
        <p className="text-sm text-center text-slate-600">حساب ندارید؟ <Link href="/signup" className="text-brand font-semibold hover:underline">ثبت‌نام رایگان ۱۵ روزه</Link></p>
      </form>
    </div>
  );
}

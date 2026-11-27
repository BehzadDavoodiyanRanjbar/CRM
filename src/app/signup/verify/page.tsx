import Link from 'next/link';
import '@/components/auth.css';
import { sendSignupSmsAction, verifySignupAction } from '../../actions';
import { getDb } from '@/db';
import { peekTrialSignup, signupSmsStatus } from '@/lib/dal/admin';
import { smsConfigured } from '@/lib/sms';
import { BRAND } from '@/lib/brand';

// The link only shows a button; the firm is created by the POST, so mail scanners that open links cannot complete a sign-up.
export default async function Verify({ searchParams }: { searchParams: Promise<{ t?: string; err?: string; ok?: string }> }) {
  const { t, err, ok: okMsg } = await searchParams;
  const sms = smsConfigured() && !!t ? (await signupSmsStatus(getDb(), t)) : null;
  const ok = !!t && (await peekTrialSignup(getDb(), t));
  return (
    <div className="au">
      <div className="card w-full max-w-md space-y-4 shadow-xl text-center">
        <div className="mx-auto w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        {ok ? (
          sms ? (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-brand">تأیید موبایل</h1>
              <p className="text-sm text-slate-600">ایمیل شما تأیید شد. برای تکمیل ثبت‌نام، کدی که به موبایل <b dir="ltr">{sms.masked}</b> پیامک می‌شود را وارد کنید.</p>
              {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
              {okMsg && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{okMsg}</p>}
              <form action={sendSignupSmsAction}><input type="hidden" name="t" value={t} /><button className="btn-ghost w-full">{sms.codeSent ? 'ارسال دوباره‌ی کد' : 'ارسال کد پیامکی'}</button>{sms.resendIn > 0 && <p className="mt-1 text-xs text-slate-500">ارسال دوباره بعد از {sms.resendIn} ثانیه ممکن است.</p>}</form>
              <form action={verifySignupAction} className="space-y-3"><input type="hidden" name="t" value={t} />
                <input name="code" className="inp text-center tracking-[.5em]" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="------" required />
                <button className="btn w-full">تأیید و تکمیل ثبت‌نام</button></form>
            </div>
          ) : (
            <form action={verifySignupAction} className="space-y-4">
              <input type="hidden" name="t" value={t} />
              <h1 className="text-xl font-bold text-brand">تأیید ایمیل</h1>
              <p className="text-sm text-slate-600">برای تکمیل ثبت‌نام و شروع ۱۵ روز آزمایشی، دکمه‌ی زیر را بزنید.</p>
              {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
              <button className="btn w-full">تأیید ایمیل و تکمیل ثبت‌نام</button>
            </form>
          )
        ) : (
          <>
            <h1 className="text-xl font-bold text-red-700">لینک نامعتبر است</h1>
            <p className="text-sm text-slate-600">این لینک اشتباه، استفاده‌شده یا منقضی است. دوباره ثبت‌نام کنید.</p>
            <Link href="/signup" className="btn inline-block">ثبت‌نام</Link>
          </>
        )}
      </div>
    </div>
  );
}

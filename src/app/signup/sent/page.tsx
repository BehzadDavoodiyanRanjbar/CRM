import Link from 'next/link';
import '@/components/auth.css';
import { BRAND } from '@/lib/brand';
import { smsConfigured } from '@/lib/sms';

export default async function Sent({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div className="au">
      <div className="card w-full max-w-md space-y-4 shadow-xl text-center">
        <div className="mx-auto w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        <h1 className="text-xl font-bold text-brand">ایمیل تأیید ارسال شد</h1>
        <p className="text-sm text-slate-600">یک ایمیل به <b dir="ltr">{e ?? ''}</b> فرستادیم. روی لینک داخل آن بزنید تا ثبت‌نام کامل شود. لینک ۲۴ ساعت معتبر است.</p>
        {smsConfigured() && <p className="text-sm text-slate-600">بعد از کلیک روی لینک، یک کد پیامکی هم به موبایل شما می‌آید که باید وارد کنید.</p>}
        <p className="text-xs text-slate-500">ایمیل را پیدا نکردید؟ پوشه‌ی هرزنامه (Spam) را هم ببینید.</p>
        <Link href="/signup" className="text-brand font-semibold hover:underline text-sm">اصلاح اطلاعات / ارسال دوباره</Link>
      </div>
    </div>
  );
}

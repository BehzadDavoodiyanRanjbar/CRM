import '@/components/auth.css';
import { BRAND } from '@/lib/brand';
import { getDb } from '@/db';
import { signatureByToken } from '@/lib/dal/signature';
import { toFaDigits } from '@/lib/text';
import { todayJalali } from '@/lib/jalali';
import { confirmSignAction, sendSignCodeAction } from '../../sign-actions';

export const metadata = { robots: { index: false, follow: false } };

export default async function SignPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ ok?: string; err?: string; ch?: string }> }) {
  const { token } = await params; const sp = await searchParams;
  const s = await signatureByToken(getDb(), token);
  const ch = sp.ch === 'SMS' ? 'SMS' : 'EMAIL';
  return (
    <div className="au">
      <div className="card w-full max-w-xl space-y-4 shadow-xl">
        <div className="mx-auto w-fit rounded-xl bg-[#0e2347] px-4 py-2"><img src="/logo-white.png" alt={BRAND.company} width={88} height={58} /></div>
        {!s ? <p className="text-center text-slate-700">این پیوند معتبر نیست. از موسسه‌ی خود پیوند تازه بخواهید.</p> : <>
          <h1 className="text-xl font-bold text-brand text-center">تأیید الکترونیک</h1>
          <p className="text-sm text-slate-600 text-center">{s.firmName}</p>
          {sp.ok && <div className="rounded-lg bg-green-50 border border-green-300 text-green-800 text-sm p-3 text-center">{sp.ok}</div>}
          {sp.err && <div role="alert" className="rounded-lg bg-red-50 border border-red-300 text-red-800 text-sm p-3 text-center">{sp.err}</div>}
          <div className="border rounded-lg p-3 text-sm space-y-1">
            <div className="font-semibold">{s.payload.title}</div>
            {s.payload.lines.map((l, i) => <div key={i} className="text-slate-600">{l}</div>)}
            <div className="text-slate-600">امضاکننده: {s.row.signerName}</div>
            {s.payload.fileStored && <a className="text-brand hover:underline inline-block mt-1" href={`/sign/${token}/file`}>دانلود و مطالعه‌ی سند ({s.payload.fileName})</a>}
            <div className="text-xs text-slate-500 break-all" dir="ltr">SHA-256: {s.row.docHash}</div>
          </div>
          {s.status === 'SIGNED' && <div className="border border-green-400 bg-green-50 rounded-lg p-3 text-sm space-y-1">
            <div className="font-semibold text-green-800">✓ این سند تأیید شده است</div>
            <div>امضاکننده: {s.row.signerName}</div>
            <div>زمان: {toFaDigits(todayJalali(s.row.signedAt!))} — {s.row.signedAt!.toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' })} (وقت تهران)</div>
            <div>روش تأیید: {s.row.signedChannel === 'SMS' ? 'کد پیامکی' : 'کد ایمیلی'}</div>
            <div dir="ltr" className="text-xs text-slate-500">IP: {s.row.signedIp}</div>
            <p className="text-xs text-slate-500">می‌توانید این صفحه را چاپ یا به‌صورت PDF ذخیره کنید.</p></div>}
          {s.status === 'CANCELLED' && <p className="text-center text-red-700">این درخواست لغو شده است.</p>}
          {s.status === 'EXPIRED' && <p className="text-center text-red-700">مهلت این پیوند تمام شده است. از موسسه پیوند تازه بخواهید.</p>}
          {s.status === 'PENDING' && <>
            <form action={sendSignCodeAction} className="space-y-2"><input type="hidden" name="token" value={token} />
              <p className="text-sm">۱) دریافت کد تأیید:</p>
              <div className="flex flex-wrap gap-2">
                {s.channels.email && <button name="channel" value="EMAIL" className="btn-ghost">ارسال کد به ایمیل {s.maskedEmail}</button>}
                {s.channels.sms && <button name="channel" value="SMS" className="btn-ghost">ارسال کد با پیامک به {s.maskedMobile}</button>}
                {!s.channels.email && !s.channels.sms && <p className="text-sm text-red-700">راه دریافت کد فعال نیست؛ با موسسه تماس بگیرید.</p>}</div></form>
            <form action={confirmSignAction} className="space-y-3"><input type="hidden" name="token" value={token} /><input type="hidden" name="channel" value={ch} />
              <div><label className="lbl" htmlFor="code">۲) کد ۶ رقمی دریافتی</label><input id="code" name="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={8} className="inp" required /></div>
              <label className="text-sm flex items-start gap-2"><input type="checkbox" name="agree" value="1" className="mt-1" /> محتوای سند را دیده‌ام و می‌پذیرم؛ این تأییدِ من است.</label>
              <button className="btn w-full">تأیید نهایی</button></form>
            <p className="text-xs text-slate-500">در لحظه‌ی تأیید، نام، زمان، نشانی اینترنتی (IP) و اثر انگشت دیجیتال سند ثبت می‌شود. این تأیید، امضای دیجیتال با گواهی رسمی نیست.</p></>}
        </>}
      </div>
    </div>
  );
}

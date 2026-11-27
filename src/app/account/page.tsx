import QRCode from 'qrcode';
import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { BRAND } from '@/lib/brand';
import { twofaPending, twofaStatus } from '@/lib/dal/twofa';
import { changeOwnPasswordAction, twofaConfirmAction, twofaDisableAction, twofaStartAction } from '../actions';

export default guarded(async function Account({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, name, wrap } = await pageCtx();
  const st = await twofaStatus(ctx);
  const pend = st.pending ? await twofaPending(ctx, BRAND.product) : null;
  const qr = pend ? await QRCode.toDataURL(pend.uri, { margin: 1, width: 220 }) : null;
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">حساب من</h1>
    <p className="text-sm text-slate-600 mb-4">{name}</p>
    <Flash sp={sp} />
    <div className="card mb-4" id="twofa">
      <h2 className="font-semibold mb-2">ورود دومرحله‌ای</h2>
      <p className="text-sm text-slate-600 mb-3">با فعال‌سازی، هنگام ورود علاوه بر گذرواژه، یک کد ۶ رقمی از برنامه‌ی احراز هویت گوشی (مثل Google Authenticator، Microsoft Authenticator یا Aegis) لازم است. اگر گذرواژه‌ی شما لو برود، بدون گوشی‌تان کسی وارد نمی‌شود.</p>
      {st.enabled && <>
        <p className="text-sm text-green-700 mb-3">وضعیت: فعال ✓</p>
        <form action={twofaDisableAction} className="flex flex-wrap gap-2 items-end">
          <div><label className="lbl">گذرواژه</label><input name="password" type="password" dir="ltr" className="inp" required autoComplete="current-password" /></div>
          <div><label className="lbl">کد فعلی برنامه</label><input name="code" dir="ltr" inputMode="numeric" className="inp" required autoComplete="one-time-code" /></div>
          <button className="btn-ghost">غیرفعال‌کردن</button>
        </form>
        <p className="text-xs text-slate-500 mt-2">اگر گوشی را گم کرده‌اید، مدیر موسسه می‌تواند ورود دومرحله‌ای شما را بازنشانی کند.</p>
      </>}
      {!st.enabled && !pend && <form action={twofaStartAction}><p className="text-sm mb-3">وضعیت: غیرفعال</p><button className="btn">شروع فعال‌سازی</button></form>}
      {!st.enabled && pend && qr && <div className="space-y-3">
        <p className="text-sm">۱) در برنامه‌ی احراز هویت گوشی، «افزودن حساب» را بزنید و این تصویر را اسکن کنید (یا کلید زیر را دستی وارد کنید).</p>
        <img src={qr} alt="QR" width={220} height={220} className="border rounded" />
        <p className="text-sm">کلید دستی: <code dir="ltr" className="bg-slate-100 px-2 py-1 rounded select-all">{pend.secret}</code></p>
        <form action={twofaConfirmAction} className="flex flex-wrap gap-2 items-end">
          <div><label className="lbl">۲) کد ۶ رقمی که برنامه نشان می‌دهد</label><input name="code" dir="ltr" inputMode="numeric" className="inp" required autoComplete="one-time-code" /></div>
          <button className="btn">تأیید و فعال‌سازی</button>
        </form>
      </div>}
    </div>
    <div className="card" id="password">
      <h2 className="font-semibold mb-2">تغییر گذرواژه</h2>
      <form action={changeOwnPasswordAction} className="flex flex-wrap gap-2 items-end">
        <div><label className="lbl">گذرواژه‌ی جدید</label><input name="password" type="password" dir="ltr" className="inp" required autoComplete="new-password" /></div>
        <div><label className="lbl">تکرار گذرواژه</label><input name="password2" type="password" dir="ltr" className="inp" required autoComplete="new-password" /></div>
        <button className="btn-ghost">تغییر گذرواژه</button>
      </form>
    </div>
  </>);
});

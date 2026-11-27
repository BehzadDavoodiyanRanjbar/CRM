import { guarded, pageCtx } from '@/components/page';
import Link from 'next/link';
import { Flash, fa, faDate } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { getTaxSettings, listProducts, listUnits, unitTitles } from '@/lib/dal/invoices';
import { moodianSettings } from '@/lib/dal/moodian';
import { readiness, readyForProd } from '@/lib/invoice/readiness';
import { ConfirmButton } from '@/components/confirm-button';
import { generateKeyAction, networkTestAction, removeKeyAction, saveApiUrlAction, saveKeyAction, saveKeyIdAction, testConnectionAction, probeAction } from '../../moodian-actions';
import { deleteProductAction, saveProductAction, saveTaxSettingsAction } from '../../invoice-actions';

export default guarded(async function TaxSettings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  need(ctx, 'invoice.manage');
  const st = await getTaxSettings(ctx); const products = await listProducts(ctx); const units = await listUnits(ctx); const titles = await unitTitles(ctx); const envs = [{ ms: await moodianSettings(ctx, 'sandbox'), label: 'محیط آزمایشی (Sandbox)', cls: 'text-yellow-800' }, { ms: await moodianSettings(ctx, 'prod'), label: 'محیط واقعی', cls: 'text-red-800' }]; const editing = products.find((p) => p.id === sp.edit);
  const rd = readiness({ economicCode: st.economicCode, taxMemoryId: st.taxMemoryId, defaultSstid: st.defaultSstid, seller: st.seller, prod: { hasKey: envs[1].ms.hasKey, orgKeyId: envs[1].ms.orgKeyId }, productCount: products.length, unitCount: units.length }); const rdOk = readyForProd(rd);
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">تنظیمات سامانه مؤدیان</h1>
    <p className="text-sm text-slate-600 mb-4">مشخصات فروشنده (موسسه) برای صدور صورتحساب الکترونیک. محیط پیش‌فرض «آزمایشی (Sandbox)» است. نرخ‌ها و شناسه‌ها باید با آخرین دستورالعمل سازمان امور مالیاتی تطبیق داده شود.</p><Flash sp={sp} />
    <div className={`card mb-6 text-sm ${rdOk ? 'border-green-300' : 'border-amber-300'}`}>
      <h2 className="font-semibold mb-2">آمادگی ارسال واقعی: {rdOk ? <span className="text-green-700">همه‌ی موارد الزامی کامل است</span> : <span className="text-amber-700">هنوز موارد الزامی ناقص است</span>}</h2>
      <ul className="grid gap-1 md:grid-cols-2">{rd.map((x) => <li key={x.key}>{x.ok ? '✅' : x.required ? '⛔' : '⚠️'} <b>{x.label}</b>{!x.ok && <span className="text-slate-600"> — {x.hint}{x.required ? '' : ' (اختیاری)'}</span>}</li>)}</ul>
      <p className="text-slate-500 mt-2">تا وقتی موارد الزامی کامل نشده، محیط را روی «واقعی» نگذارید.</p></div>
    <form action={saveTaxSettingsAction} className="card grid gap-3 md:grid-cols-3 mb-6"><input type="hidden" name="back" value="/admin/tax" />
      <div><label className="lbl">کد اقتصادی فروشنده (۱۱ یا ۱۴ رقم)</label><input name="economicCode" defaultValue={st.economicCode} className="inp" dir="ltr" inputMode="numeric" /></div>
      <div><label className="lbl">شناسه یکتای حافظه مالیاتی (۶ کاراکتر)</label><input name="taxMemoryId" defaultValue={st.taxMemoryId} className="inp" dir="ltr" maxLength={6} /></div>
      <div><label className="lbl">کد شعبه (اختیاری)</label><input name="branchCode" defaultValue={st.branchCode} className="inp" dir="ltr" /></div>
      <div><label className="lbl">محیط ارسال</label><select name="env" defaultValue={st.env} className="inp"><option value="sandbox">آزمایشی (Sandbox)</option><option value="prod">واقعی (فاکتور واقعی ثبت می‌شود)</option></select></div>
      <div><label className="lbl">نرخ پیش‌فرض ارزش‌افزوده (٪) — نیازمند تأیید با قانون جاری</label><input name="defaultVat" defaultValue={st.defaultVat} className="inp" dir="ltr" inputMode="decimal" /></div>
      <div><label className="lbl">شناسه کالا/خدمت پیش‌فرض (۱۳ رقم)</label><input name="defaultSstid" defaultValue={st.defaultSstid} className="inp" dir="ltr" inputMode="numeric" /></div>
      <div className="md:col-span-3 border-t pt-3 mt-1"><b className="text-sm">تنظیمات عمومی ارتباط با سامانه مؤدیان</b></div>
      <div><label className="lbl">مهلت انتظار برای پاسخ (ثانیه، ۱۰ تا ۳۰۰)</label><input name="timeoutSec" defaultValue={st.timeoutSec} className="inp" dir="ltr" inputMode="numeric" /></div>
      <div><label className="lbl">تعداد تلاش مجدد هنگام قطع اتصال (۰ تا ۶)</label><input name="connectRetries" defaultValue={st.connectRetries} className="inp" dir="ltr" inputMode="numeric" /></div>
      <div className="text-xs text-slate-500 self-end">تلاش مجدد فقط برای خطاهای «پیش از اتصال» است؛ فاکتور هرگز دوبار ارسال نمی‌شود.</div>
      <div className="md:col-span-3 border-t pt-3 mt-1"><b className="text-sm">مشخصات فروشنده برای چاپ فاکتور (اختیاری؛ فقط در برگه‌ی چاپ دیده می‌شود)</b></div>
      <div><label className="lbl">نام شخص حقیقی/حقوقی</label><input name="seller_name" defaultValue={st.seller.name} className="inp" /></div>
      <div><label className="lbl">شماره ثبت</label><input name="seller_regNo" defaultValue={st.seller.regNo} className="inp" dir="ltr" /></div>
      <div><label className="lbl">شناسه ملی</label><input name="seller_nationalId" defaultValue={st.seller.nationalId} className="inp" dir="ltr" /></div>
      <div><label className="lbl">کد پستی</label><input name="seller_postalCode" defaultValue={st.seller.postalCode} className="inp" dir="ltr" /></div>
      <div><label className="lbl">تلفن</label><input name="seller_phone" defaultValue={st.seller.phone} className="inp" dir="ltr" /></div>
      <div><label className="lbl">استان</label><input name="seller_province" defaultValue={st.seller.province} className="inp" /></div>
      <div><label className="lbl">شهر</label><input name="seller_city" defaultValue={st.seller.city} className="inp" /></div>
      <div className="md:col-span-2"><label className="lbl">نشانی</label><input name="seller_address" defaultValue={st.seller.address} className="inp" /></div>
      <div className="md:col-span-3"><button className="btn">ذخیره تنظیمات</button></div></form>
    <div className={`rounded p-3 mb-4 text-sm font-semibold ${st.env === 'prod' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>{st.env === 'prod' ? 'محیط فعال: واقعی — فاکتورها رسماً در سامانه‌ی مؤدیان ثبت می‌شوند' : 'محیط فعال: آزمایشی (Sandbox) — فاکتورها واقعی نیستند'}</div>
    <h2 className="font-semibold mb-2">کلید و اتصال به سامانه مؤدیان (برای هر محیط جدا)</h2>
    <p className="text-sm text-slate-600 mb-3">کلید عمومی و شناسه‌ی کلید هر محیط را باید در کارپوشه‌ی همان محیط ثبت کنید؛ کلید آزمایشی در محیط واقعی کار نمی‌کند و برعکس. فاکتور هر محیط فقط در همان محیط دیده می‌شود.</p>
    {envs.map(({ ms, label, cls }) => (
    <div key={ms.env} className="card mb-4 text-sm">
      <h3 className={`font-semibold mb-2 ${cls}`}>{label}{ms.env === ms.activeEnv && <span className="ms-2 text-xs bg-slate-200 text-slate-700 rounded px-2 py-0.5">محیط فعال</span>}</h3>
      <p className="mb-2">وضعیت کلید خصوصی: {ms.hasKey ? <b className="text-green-700">ثبت شده (رمزنگاری‌شده؛ هرگز نمایش داده نمی‌شود)</b> : <b className="text-amber-700">ثبت نشده</b>}{ms.keyCreatedAt && <span className="text-slate-500"> — ساخت: {faDate(ms.keyCreatedAt)}</span>}</p>
      {!ms.hasKey && <form action={generateKeyAction} className="mb-3"><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} /><button className="btn">ساخت جفت‌کلید برای {label}</button><p className="text-slate-600 mt-1">کلید خصوصی در برنامه می‌ماند و کلید عمومی را باید در کارپوشه‌ی {label} بارگذاری کنید.</p></form>}
      {ms.hasKey && <div className="mb-3"><label className="lbl">کلید عمومی {label} (در کارپوشه‌ی {label} → بارگذاری کلید عمومی وارد کنید)</label><textarea readOnly className="inp font-mono text-xs" dir="ltr" rows={7} defaultValue={ms.publicKeyPem} /></div>}
      <form action={saveKeyIdAction} className="grid gap-2 md:grid-cols-4 mb-3"><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} />
        <div className="md:col-span-3"><label className="lbl">شناسه کلید {label} (اگر کارپوشه بعد از ثبت کلید داد؛ وگرنه خالی)</label><input name="keyId" className="inp" dir="ltr" defaultValue={ms.keyId} /></div><div className="flex items-end"><button className="btn-ghost">ذخیره شناسه</button></div></form>
      <details className="mb-3"><summary className="cursor-pointer text-brand">ثبت کلید خصوصیِ موجود (اگر قبلاً ساخته‌اید)</summary>
        <form action={saveKeyAction} className="grid gap-2 mt-2"><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} />
          <div><label className="lbl">کلید خصوصی (PEM — PKCS#8، شروع با BEGIN PRIVATE KEY)</label><textarea name="privateKey" className="inp font-mono text-xs" dir="ltr" rows={6} required autoComplete="off" /></div>
          <div><label className="lbl">شناسه کلید (اختیاری)</label><input name="keyId" className="inp" dir="ltr" defaultValue={ms.keyId} /></div>
          <div><ConfirmButton className="btn" msg="کلید فعلی این محیط با کلید جدید جایگزین شود؟">ذخیره کلید</ConfirmButton></div></form></details>
      <form action={saveApiUrlAction} className="grid gap-2 md:grid-cols-4 mb-3"><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} />
        <div className="md:col-span-3"><label className="lbl">آدرس API {label} ({ms.customUrl ? 'سفارشی' : 'پیش‌فرض — نیازمند تأیید با کارپوشه'})</label><input name="apiUrl" className="inp" dir="ltr" defaultValue={ms.apiUrl} /></div><div className="flex items-end"><button className="btn-ghost">ذخیره آدرس</button></div></form>
      <div className="flex flex-wrap gap-2">
        <form action={networkTestAction}><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} /><button className="btn-ghost">تست شبکه</button></form>
        {ms.hasKey && <form action={testConnectionAction}><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} /><button className="btn">آزمایش اتصال و توکن</button></form>}
        {ms.hasKey && <form action={probeAction}><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} /><button className="btn-ghost">تشخیص کامل (۴ گام)</button></form>}
        {ms.hasKey && <form action={removeKeyAction}><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="keyEnv" value={ms.env} /><ConfirmButton msg="کلید این محیط حذف شود؟ بدون کلید ارسال ممکن نیست.">حذف کلید</ConfirmButton></form>}
      </div>
    </div>))}
    <p className="text-sm text-slate-600 mb-6">اگر خطای اتصال گرفتید، متن دقیق خطا را برای پشتیبانی بفرستید. گزارش همه‌ی ارسال‌ها و استعلام‌ها: «گزارش ارسال‌ها» در صفحه‌ی فاکتورها. این ابزار «ثبت کمکی» است و جایگزین مشاور مالیاتی رسمی نیست.</p>
    <h2 className="font-semibold mb-2">فهرست کالا و خدمات</h2>
    <div className="flex items-center gap-3 mb-2"><Link href="/admin/tax/units" className="btn-ghost">فهرست واحدهای اندازه‌گیری</Link></div>
    <p className="text-sm text-slate-600 mb-3">شناسه ۱۳ رقمی را از فهرست رسمی «شناسه کالا و خدمات» سازمان بردارید؛ برنامه آن را حدس نمی‌زند.</p>
    <form key={editing?.id ?? 'new'} action={saveProductAction} className="card grid gap-3 md:grid-cols-5 mb-4"><input type="hidden" name="back" value="/admin/tax" />{editing && <input type="hidden" name="id" value={editing.id} />}
      {editing && <div className="md:col-span-5 text-sm text-amber-700">ویرایش «{editing.title}»</div>}
      <div><label className="lbl">شناسه (۱۳ رقم)</label><input name="sstid" className="inp" dir="ltr" required maxLength={13} inputMode="numeric" defaultValue={editing?.sstid ?? ''} /></div>
      <div className="md:col-span-2"><label className="lbl">شرح</label><input name="title" className="inp" required maxLength={400} placeholder="مثلاً خدمات حسابرسی" defaultValue={editing?.title ?? ''} /></div>
      <div><label className="lbl">کد واحد اندازه‌گیری (عدد؛ اختیاری)</label><input name="mu" className="inp" dir="ltr" inputMode="numeric" maxLength={8} list="mu-list" defaultValue={editing?.mu ?? ''} /><datalist id="mu-list">{units.map((u) => <option key={u.id} value={u.code}>{u.title}</option>)}</datalist></div>
      <div><label className="lbl">نرخ ارزش‌افزوده ٪ (اختیاری)</label><input name="vatRate" className="inp" dir="ltr" inputMode="decimal" defaultValue={editing?.vatRate ?? ''} /></div>
      <div className="md:col-span-5 flex gap-2"><button className="btn">{editing ? 'ذخیره تغییرات' : 'افزودن به فهرست'}</button>{editing && <Link href="/admin/tax" className="btn-ghost">انصراف</Link>}</div></form>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">شناسه</th><th className="th">شرح</th><th className="th">واحد</th><th className="th">نرخ ٪</th><th /></tr></thead>
      <tbody>{products.map((p) => <tr key={p.id}><td className="td" dir="ltr">{fa(p.sstid)}</td><td className="td">{p.title}</td><td className="td">{p.mu ? (titles[p.mu] ? `${titles[p.mu]} (${fa(p.mu)})` : fa(p.mu)) : '—'}</td><td className="td">{p.vatRate === null ? '—' : fa(p.vatRate)}</td>
        <td className="td flex gap-2"><Link href={`/admin/tax?edit=${p.id}`} className="btn-ghost">ویرایش</Link><form action={deleteProductAction}><input type="hidden" name="back" value="/admin/tax" /><input type="hidden" name="id" value={p.id} /><button className="btn-danger">حذف</button></form></td></tr>)}
        {!products.length && <tr><td className="td text-slate-500" colSpan={5}>هنوز موردی ثبت نشده است.</td></tr>}</tbody></table></div>
  </>);
});

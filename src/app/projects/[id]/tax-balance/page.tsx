import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { canDo } from '@/lib/dal/core';
import { loadProject } from '@/lib/dal/crm';
import { DEFAULT_RATE_PCT, listTaxBalances, listTbStatements } from '@/lib/dal/tax-balance';
import { createTaxAction, deleteTaxAction } from '../../../tax-actions';

export default guarded(async function TaxBalances({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const info = await loadProject(ctx, id); const runs = await listTaxBalances(ctx, id); const tbs = await listTbStatements(ctx, id);
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">تراز مالیاتی (عملکرد) از روی تراز آزمایشی</h1>
      <div className="text-sm text-slate-600">{info.customer.name} — {fa(info.project.title)}</div></div><Link className="btn-ghost" href={`/projects/${id}`}>بازگشت به پروژه</Link></div>
    <Flash sp={sp} />
    {canDo(ctx, 'fs.manage') && <div className="card mb-6">
      <h2 className="font-semibold mb-1">ساخت تراز مالیاتی تازه</h2>
      <p className="text-sm text-slate-600 mb-3">برنامه از روی تراز آزمایشی بارگذاری‌شده، سود و زیان را حساب می‌کند، تعدیلات مالیاتی را پیشنهاد می‌دهد و درآمد مشمول، مالیات و مبلغ قابل پرداخت را می‌سازد؛ بدون هوش مصنوعی. همه‌ی مراحل قابل اصلاح دستی است.</p>
      {tbs.length === 0 ? <div className="text-sm bg-amber-50 border border-amber-200 rounded p-3">هنوز تراز آزمایشی‌ای در این پروژه نیست. ابتدا از «صورت‌های مالی» فایل تراز آزمایشی (اکسل یا CSV) را بارگذاری کنید. <Link className="underline" href={`/projects/${id}/financials`}>رفتن به صورت‌های مالی</Link></div> :
      <form action={createTaxAction} className="grid gap-3 md:grid-cols-3">
        <input type="hidden" name="projectId" value={id} />
        <label className="text-sm md:col-span-2">تراز آزمایشی<select name="statementId" className="inp mt-1" required>{tbs.map((s) => <option key={s.id} value={s.id}>{fa(s.periodEnd)} — {s.fileName} ({fa(s.rowCount)} حساب)</option>)}</select></label>
        <label className="text-sm">سال مالی<input name="year" dir="ltr" defaultValue={info.project.year} className="inp mt-1" required /></label>
        <label className="text-sm md:col-span-3">عنوان (اختیاری)<input name="title" maxLength={200} className="inp mt-1" /></label>
        <label className="text-sm">نرخ مالیات (٪)<input name="ratePct" dir="ltr" defaultValue={DEFAULT_RATE_PCT} className="inp mt-1" /><span className="text-xs text-amber-700">پیش‌فرض ۲۵٪ است؛ نرخ سال مربوط را با مقررات کنترل کنید.</span></label>
        <label className="text-sm">زیان سنواتی قابل انتقال (ریال)<input name="lossCarried" dir="ltr" defaultValue="0" className="inp mt-1" /></label>
        <label className="text-sm">کسورات و علی‌الحساب (ریال)<input name="withheld" dir="ltr" defaultValue="0" className="inp mt-1" /></label>
        <label className="text-sm md:col-span-2">استهلاک مالیاتی قابل قبول (ریال، اختیاری)<input name="taxDepreciation" dir="ltr" className="inp mt-1" placeholder="اگر خالی بماند، هشدار داده می‌شود" /></label>
        <div className="flex items-end gap-2"><button className="btn">ساخت تراز مالیاتی</button><a className="btn-ghost" href="/api/tax-template" download>دانلود قالب دستی (اکسل)</a></div>
      </form>}
    </div>}
    <div className="card overflow-x-auto"><h2 className="font-semibold mb-2">تراز مالیاتی‌های قبلی</h2>
      <table className="w-full"><thead><tr><th className="th">عنوان</th><th className="th">سال</th><th className="th">تاریخ ساخت</th><th className="th" /></tr></thead><tbody>
        {runs.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>هنوز تراز مالیاتی ساخته نشده است.</td></tr>}
        {runs.map((r) => <tr key={r.id}><td className="td">{r.title}</td><td className="td">{fa(r.year)}</td><td className="td">{new Date(r.createdAt).toLocaleDateString('fa-IR-u-ca-persian')}</td>
          <td className="td flex gap-2"><Link className="btn" href={`/projects/${id}/tax-balance/${r.id}`}>باز کردن</Link>
            {canDo(ctx, 'fs.manage') && <form action={deleteTaxAction}><input type="hidden" name="projectId" value={id} /><input type="hidden" name="id" value={r.id} /><ConfirmButton msg="این تراز مالیاتی حذف شود؟" className="btn-danger">حذف</ConfirmButton></form>}</td></tr>)}
      </tbody></table></div>
  </>);
});

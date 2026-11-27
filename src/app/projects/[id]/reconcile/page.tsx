import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { canDo, todayOf } from '@/lib/dal/core';
import { loadProject } from '@/lib/dal/crm';
import { listReconRuns } from '@/lib/dal/recon';
import { parseJalali } from '@/lib/jalali';
import { DATASETS, DATASET_LABELS, DEFAULT_PARAMS, QUARTER_LABELS } from '@/lib/recon/types';
import { createReconAction, deleteReconAction } from '../../../recon-actions';

const HINT: Record<string, string> = {
  MOODIAN_SALES: 'گزارش صورتحساب‌های فروش (صادرشده) از «کارپوشه‌ی» سامانه مودیان — اکسل',
  MOODIAN_PURCHASES: 'گزارش صورتحساب‌های خرید (دریافتی) از سامانه مودیان — اکسل',
  ACC_SALES: 'گزارش فروش/فاکتورهای فروش از نرم‌افزار حسابداری',
  ACC_PURCHASES: 'گزارش خرید/فاکتورهای خرید از نرم‌افزار حسابداری',
  ACC_EXPENSES: 'گزارش هزینه‌ها (در صورتی که خریدهای خدماتی و هزینه‌ای جدا ثبت می‌شود)',
};

export default guarded(async function Reconcile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const info = await loadProject(ctx, id); const runs = await listReconRuns(ctx, id);
  const today = parseJalali(todayOf(ctx)); const year = today?.y ?? info.project.year; const q = today ? Math.ceil(today.m / 3) : 1;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">مغایرت‌گیری سامانه مودیان با نرم‌افزار حسابداری</h1>
      <div className="text-sm text-slate-600">{info.customer.name} — {fa(info.project.title)}</div></div><Link className="btn-ghost" href={`/projects/${id}`}>بازگشت به پروژه</Link></div>
    <Flash sp={sp} />
    {canDo(ctx, 'fs.upload') && <form action={createReconAction} className="card mb-6 grid gap-4">
      <input type="hidden" name="projectId" value={id} />
      <h2 className="font-semibold">مغایرت‌گیری تازه (برای کنترل اظهارنامه‌ی ارزش افزوده)</h2>
      <p className="text-sm text-slate-600">فایل‌های اکسل (یا CSV) را بگذارید. لازم نیست هر پنج گزارش را داشته باشید؛ ولی برای هر بخش (فروش یا خرید) هر دو طرف لازم است. سرستون‌ها خودکار تشخیص داده می‌شود؛ اگر نشد، «قالب استاندارد» را دانلود و داده را در آن بریزید.</p>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="text-sm md:col-span-2">عنوان (اختیاری)<input name="title" maxLength={200} className="inp mt-1" placeholder="مثلاً ارزش افزوده‌ی فصل تابستان" /></label>
        <label className="text-sm">سال (شمسی)<input name="year" dir="ltr" defaultValue={year} className="inp mt-1" required /></label>
        <label className="text-sm">فصل<select name="quarter" defaultValue={q} className="inp mt-1">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{QUARTER_LABELS[n]}</option>)}</select></label>
        <label className="text-sm">حد مجاز اختلاف مبلغ (ریال)<input name="toleranceRial" dir="ltr" defaultValue={DEFAULT_PARAMS.toleranceRial} className="inp mt-1" /></label>
        <label className="text-sm">حد مجاز اختلاف تاریخ (روز)<input name="dateDays" dir="ltr" defaultValue={DEFAULT_PARAMS.dateDays} className="inp mt-1" /></label>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {DATASETS.map((d) => <label key={d} className="text-sm card" style={{ background: d.startsWith('MOODIAN') ? '#f3f7ff' : '#fafafa' }}><b>{DATASET_LABELS[d]}</b><span className="block text-xs text-slate-500 mb-1">{HINT[d]}</span><input type="file" name={`file_${d}`} accept=".xlsx,.csv" className="inp" /></label>)}
      </div>
      <div className="flex flex-wrap gap-2 items-center"><button className="btn">اجرای مغایرت‌گیری</button><a className="btn-ghost" href="/api/recon-template" download>دانلود قالب استاندارد اکسل</a>
        <span className="text-xs text-slate-500">فایل‌ها فقط برای محاسبه خوانده می‌شوند و ردیف‌ها در پروژه نگه‌داری می‌شود.</span></div>
    </form>}
    <div className="card overflow-x-auto"><h2 className="font-semibold mb-2">مغایرت‌گیری‌های قبلی</h2>
      <table className="w-full"><thead><tr><th className="th">عنوان</th><th className="th">دوره</th><th className="th">فایل‌ها</th><th className="th">تاریخ</th><th className="th" /></tr></thead><tbody>
        {runs.length === 0 && <tr><td className="td text-slate-500" colSpan={5}>هنوز مغایرت‌گیری انجام نشده است.</td></tr>}
        {runs.map((r) => <tr key={r.id}><td className="td">{r.title}</td><td className="td">{QUARTER_LABELS[r.quarter]} {fa(r.year)}</td><td className="td">{r.files.map((f) => `${DATASET_LABELS[f.dataset]} (${fa(f.rows)})`).join('، ')}</td>
          <td className="td">{new Date(r.createdAt).toLocaleDateString('fa-IR-u-ca-persian')}</td>
          <td className="td flex gap-2"><Link className="btn" href={`/projects/${id}/reconcile/${r.id}`}>نتیجه</Link>
            {canDo(ctx, 'fs.manage') && <form action={deleteReconAction}><input type="hidden" name="projectId" value={id} /><input type="hidden" name="id" value={r.id} /><ConfirmButton msg="این مغایرت‌گیری حذف شود؟" className="btn-danger">حذف</ConfirmButton></form>}</td></tr>)}
      </tbody></table></div>
  </>);
});

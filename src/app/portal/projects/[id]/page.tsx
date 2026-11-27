import Link from 'next/link';
import { guarded } from '@/components/page';
import { portalCtx } from '@/components/portal';
import { Bar, fa, pct } from '@/components/ui';
import { portalProject } from '@/lib/dal/portal';
import { clientListStatements } from '@/lib/dal/fin-statements';
import { FinUploadForm } from '@/components/fin-upload-form';
import { Flash } from '@/components/ui';
import { clientUploadStatementAction } from '../../../portal-actions';

const TONE: Record<string, string> = { DONE: 'bg-green-100 text-green-800', IN_PROGRESS: 'bg-blue-100 text-blue-800', NEEDS_DOCS: 'bg-amber-100 text-amber-800', NOT_STARTED: 'bg-slate-100 text-slate-700' };

export default guarded(async function PortalProject({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await portalCtx();
  const v = await portalProject(ctx, id); const sts = await clientListStatements(ctx, id);
  const bySection = new Map<string, typeof v.items>();
  for (const i of v.items) bySection.set(i.section, [...(bySection.get(i.section) ?? []), i]);
  return wrap(<>
    <div className="flex items-center justify-between mb-4"><div><h1 className="text-xl font-bold">{fa(v.project.title)}</h1><div className="text-sm text-slate-600">{v.project.dossierTitle} — سال {fa(v.project.year)}{v.project.startDate ? ` — شروع ${fa(v.project.startDate)}` : ''}</div></div><Link href="/portal" className="btn-ghost">بازگشت</Link></div>
    <div className="card mb-6">{v.hasChecklist ? <Bar value={v.progress} label={`پیشرفت کلی پروژه: ${pct(v.progress)}`} /> : <p className="text-sm text-slate-500">برنامه‌ی کار هنوز منتشر نشده است.</p>}</div>
    <div className="space-y-4">{v.items.length === 0 && <div className="card text-sm text-slate-500">موسسه هنوز مرحله‌ای را برای نمایش به شما انتخاب نکرده است.</div>}
      {[...bySection.entries()].map(([sec, items]) => <div key={sec} className="card overflow-x-auto"><h2 className="font-semibold mb-2">{sec}</h2><table className="w-full"><tbody>
        {items.map((i) => <tr key={i.id}><td className="td">{i.title}</td><td className="td whitespace-nowrap">{i.plannedDate ? `تا ${fa(i.plannedDate)}` : ''}</td><td className="td"><span className={`rounded-full px-2 py-0.5 text-xs ${TONE[i.status]}`}>{i.statusLabel}</span></td></tr>)}</tbody></table></div>)}</div>
    <Flash sp={sp} />
    <div className="card mt-6"><h2 className="font-semibold mb-1">ارسال صورت‌های مالی</h2><p className="text-sm text-slate-600 mb-3">خروجی «تراز آزمایشی» یا صورت‌های مالی را از نرم‌افزار حسابداری خود به صورت اکسل یا CSV بگیرید و اینجا بفرستید؛ بلافاصله در اختیار بررسی‌کنندگان موسسه قرار می‌گیرد.</p>
      <FinUploadForm action={clientUploadStatementAction} projectId={id} back={`/portal/projects/${id}`} />
      {sts.length > 0 && <table className="w-full mt-4"><thead><tr><th className="th">نوع</th><th className="th">پایان دوره</th><th className="th">ردیف</th></tr></thead><tbody>{sts.map((x) => <tr key={x.id}><td className="td">{x.kindLabel}</td><td className="td">{fa(x.periodEnd)}</td><td className="td">{fa(x.rowCount)}</td></tr>)}</tbody></table>}</div>
    <div className="mt-6"><Link className="btn" href={`/portal/tickets?project=${id}`}>ثبت تیکت درباره‌ی این پروژه</Link></div></>);
});

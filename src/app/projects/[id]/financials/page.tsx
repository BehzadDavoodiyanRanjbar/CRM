import Link from 'next/link';
import { headers } from 'next/headers';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { FinUploadForm } from '@/components/fin-upload-form';
import { loadProject } from '@/lib/dal/crm';
import { LINK_DAYS, listStatements, listUploadLinks } from '@/lib/dal/fin-statements';
import { canDo } from '@/lib/dal/core';
import { createUploadLinkAction, revokeUploadLinkAction, uploadStatementAction } from '../../../actions';

export default guarded(async function Financials({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const info = await loadProject(ctx, id); const rows = await listStatements(ctx, id); const links = await listUploadLinks(ctx, id); const h = await headers(); const base = (process.env.APP_BASE_URL ?? '').replace(/\/$/, '') || `${(h.get('x-forwarded-proto') ?? 'https').split(',')[0]}://${h.get('x-forwarded-host') ?? h.get('host')}`; const STATE: Record<string, string> = { ACTIVE: 'فعال', REVOKED: 'باطل‌شده', EXPIRED: 'منقضی', USED_UP: 'سهمیه تمام شد' }; const here = `/projects/${id}/financials`;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">صورت‌های مالی مشتری</h1>
      <div className="text-sm text-slate-600">{info.customer.name} — {fa(info.project.title)}</div></div><Link className="btn-ghost" href={`/projects/${id}`}>بازگشت به پروژه</Link></div><Flash sp={sp} />
    {canDo(ctx, 'fs.upload') && <div className="card mb-6"><h2 className="font-semibold mb-3">بارگذاری صورت مالی</h2><FinUploadForm action={uploadStatementAction} projectId={id} back={here} />
      <p className="text-xs text-slate-500 mt-3">مشتری هم می‌تواند همین فایل را از پورتال خودش بفرستد؛ فایل‌های او با برچسب «ارسال‌شده توسط مشتری» در این فهرست دیده می‌شوند.</p></div>}
    {canDo(ctx, 'fs.manage') && <div className="card mb-6"><h2 className="font-semibold mb-1">لینک اختصاصی ارسال برای مشتری</h2>
      <p className="text-sm text-slate-600 mb-3">لینک را برای مشتری بفرستید؛ بدون ورود به پورتال می‌تواند فایل اکسل/CSV صورت مالی را بفرستد. لینک موقت است، حداکثر ۱۰ فایل می‌پذیرد و هر زمان باطل می‌شود.</p>
      <form action={createUploadLinkAction} className="flex flex-wrap items-end gap-2 mb-3"><input type="hidden" name="projectId" value={id} /><input type="hidden" name="back" value={here} />
        <div><label className="lbl">اعتبار</label><select name="days" className="inp w-32" defaultValue="7">{LINK_DAYS.map((d) => <option key={d} value={d}>{fa(d)} روز</option>)}</select></div>
        <div className="flex-1 min-w-48"><label className="lbl">توضیح (اختیاری)</label><input name="note" className="inp" placeholder="مثلاً ارسال برای آقای احمدی" /></div><button className="btn">ساخت لینک</button></form>
      {links.length > 0 && <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">لینک</th><th className="th">توضیح</th><th className="th">اعتبار تا</th><th className="th">استفاده</th><th className="th">وضعیت</th><th className="th"></th></tr></thead><tbody>
        {links.map((l) => <tr key={l.id}><td className="td"><input readOnly dir="ltr" className="inp" style={{ minWidth: 260 }} value={`${base}/upload/${l.token}`} /></td><td className="td">{l.note ?? '—'}</td>
          <td className="td">{new Date(l.expiresAt).toLocaleDateString('fa-IR-u-ca-persian')}</td><td className="td">{fa(l.used)} از {fa(l.max)}</td><td className="td">{STATE[l.state]}</td>
          <td className="td">{l.state === 'ACTIVE' && <form action={revokeUploadLinkAction}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="back" value={here} /><button className="btn-danger" style={{ minHeight: 28 }}>باطل کن</button></form>}</td></tr>)}</tbody></table></div>}</div>}
    <div className="card overflow-x-auto"><table className="w-full"><thead><tr><th className="th">نوع</th><th className="th">پایان دوره</th><th className="th">نرم‌افزار</th><th className="th">ردیف</th><th className="th">کنترل تراز</th><th className="th">ایراد باز</th><th className="th">منبع</th><th className="th"></th></tr></thead><tbody>
      {rows.length === 0 && <tr><td className="td text-slate-500" colSpan={8}>هنوز صورت مالی‌ای بارگذاری نشده است.</td></tr>}
      {rows.map((r) => <tr key={r.id}><td className="td">{r.kindLabel}</td><td className="td">{fa(r.periodEnd)}{r.periodLabel ? ` — ${fa(r.periodLabel)}` : ''}</td><td className="td">{r.software ?? '—'}</td><td className="td">{fa(r.rowCount)}</td>
        <td className="td">{r.balanced === null ? '—' : r.balanced ? 'متوازن' : <span className="text-red-700">نامتوازن</span>}</td><td className="td">{r.openRemarks ? <span className="text-red-700">{fa(r.openRemarks)}</span> : '—'}</td>
        <td className="td">{r.byClient ? 'مشتری' : 'موسسه'}</td><td className="td"><Link className="btn" href={`${here}/${r.id}`}>بررسی</Link></td></tr>)}</tbody></table></div></>);
});

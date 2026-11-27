import { guarded, pageCtx } from '@/components/page';
import Link from 'next/link';
import { Flash, fa, faDate } from '@/components/ui';
import { canDo } from '@/lib/dal/core';
import { currentYear, independenceOverview, myIndependence, qcOverview } from '@/lib/dal/quality';
import { declareIndependenceAction, saveQcReviewAction } from '../actions';

function DeclForm({ year, projectId, decl }: { year: number; projectId?: string; decl: { hasConflict: boolean; note: string | null } | null }) {
  return <form action={declareIndependenceAction} className="flex flex-wrap gap-3 items-end">
    <input type="hidden" name="year" value={year} />{projectId && <input type="hidden" name="projectId" value={projectId} />}
    <div><label className="lbl">وضعیت</label><select name="hasConflict" defaultValue={decl?.hasConflict ? '1' : '0'} className="inp"><option value="0">مستقل هستم؛ تهدید یا تعارضی ندارم</option><option value="1">تهدید استقلال / تعارض منافع دارم</option></select></div>
    <div className="min-w-56 flex-1"><label className="lbl">شرح (فقط در صورت وجود تعارض)</label><input name="note" defaultValue={decl?.note ?? ''} className="inp" /></div>
    <button className="btn-ghost">{decl ? 'ثبت دوباره' : 'ثبت اظهار'}</button></form>;
}

export default guarded(async function Quality({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const year = Number(sp.year) || currentYear(ctx);
  const mine = await myIndependence(ctx, year);
  const mgr = canDo(ctx, 'quality.manage');
  const ind = mgr ? await independenceOverview(ctx, year) : null; const qc = mgr ? await qcOverview(ctx, year) : null;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h1 className="text-xl font-bold">استقلال و کنترل کیفیت — سال {fa(year)}</h1>
      <div className="flex gap-2"><Link className="btn-ghost" href={`/quality?year=${year - 1}`}>سال قبل</Link><Link className="btn-ghost" href={`/quality?year=${year + 1}`}>سال بعد</Link></div></div>
    <p className="text-sm text-slate-600 mb-4">هر عضو موسسه سالی یک بار و برای هر کار هم جداگانه، استقلال خود را اعلام می‌کند. اگر تهدید استقلال یا تعارض منافعی وجود دارد باید شرح داده شود؛ مدیر موسسه فوراً مطلع می‌شود.</p>
    <Flash sp={sp} />
    <div className="card mb-4"><h2 className="font-semibold mb-2">اظهار استقلال سالانه‌ی من</h2>
      {mine.annual && <p className="text-sm mb-2 text-green-700">ثبت شده در {faDate(mine.annual.at)} — {mine.annual.hasConflict ? 'با اعلام تهدید/تعارض' : 'بدون تعارض'}</p>}
      <DeclForm year={year} decl={mine.annual} /></div>
    <div className="card mb-6"><h2 className="font-semibold mb-2">اظهار استقلال برای کارهای من</h2>
      {mine.projects.length === 0 ? <p className="text-sm text-slate-500">پروژه‌ای در این سال ندارید.</p> : <div className="space-y-4">{mine.projects.map((p) => <div key={p.id} className="border-t pt-3 first:border-0 first:pt-0">
        <div className="text-sm font-medium mb-2"><Link className="text-brand hover:underline" href={`/projects/${p.id}`}>{p.customer} — {p.title}</Link> {p.decl ? <span className="text-green-700 text-xs">✓ ثبت شده</span> : <span className="text-amber-700 text-xs">هنوز ثبت نشده</span>}</div>
        <DeclForm year={year} projectId={p.id} decl={p.decl} /></div>)}</div>}</div>
    {ind && qc && <>
      <h2 className="font-semibold text-lg mb-2">نمای مدیر: استقلال کارکنان</h2>
      <div className="card overflow-x-auto mb-4"><p className="text-sm mb-2">اظهار سالانه: <b>{fa(ind.annualDone)}</b> از {fa(ind.usersTotal)} نفر — اظهار پروژه‌ای: <b>{fa(ind.projectDone)}</b> از {fa(ind.projectRequired)}</p>
        <table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">نام</th><th className="p-2">سالانه</th><th className="p-2">پروژه‌ای</th><th className="p-2">بدون اظهار</th></tr></thead><tbody>
          {ind.rows.map((r) => <tr key={r.userId} className="border-t"><td className="p-2">{r.name}</td><td className="p-2">{r.annual ? (r.annual.hasConflict ? <span className="text-red-700">دارای تعارض</span> : <span className="text-green-700">✓</span>) : <span className="text-amber-700">ندارد</span>}</td>
            <td className="p-2">{fa(r.declaredProjects)} از {fa(r.requiredProjects)}</td><td className="p-2 text-slate-600">{r.missingProjects.map((m) => m.title).join('، ') || '—'}</td></tr>)}</tbody></table></div>
      {ind.conflicts.length > 0 && <div className="card border-red-300 mb-6"><h3 className="font-semibold text-red-700 mb-2">تهدید استقلال یا تعارض اعلام‌شده</h3><ul className="text-sm space-y-1">{ind.conflicts.map((c, i) => <li key={i}><b>{c.user}</b> — {c.scope}: {c.note} <span className="text-xs text-slate-400">({faDate(c.at)})</span></li>)}</ul></div>}
      <h2 id="qc" className="font-semibold text-lg mb-1">چک‌لیست کنترل کیفیت موسسه</h2>
      <p className="text-xs text-slate-500 mb-3">این فهرست، نمونه‌ی عمومی برای شروع است؛ آن را با استاندارد یا دستورالعمل رسمی کنترل کیفیتی که موسسه‌ی شما ملزم به رعایت آن است تطبیق دهید. نتیجه: <b>{fa(qc.ok)}</b> مورد مناسب، <b>{fa(qc.improve)}</b> نیازمند بهبود، <b>{fa(qc.pending)}</b> بررسی‌نشده{qc.na ? `، ${fa(qc.na)} غیرقابل‌اجرا` : ''} ({fa(qc.percentOk)}٪ مناسب).</p>
      <div className="space-y-4">{qc.groups.map((g) => <div key={g.key} className="card"><h3 className="font-semibold mb-2">{g.title}</h3><div className="space-y-3">{g.items.map((i) => <form key={i.key} action={saveQcReviewAction} className="border-t pt-3 first:border-0 first:pt-0">
        <input type="hidden" name="year" value={year} /><input type="hidden" name="itemKey" value={i.key} />
        <div className="text-sm mb-1">{i.label}</div>{i.auto && <div className="text-xs text-blue-700 mb-1">{i.auto}</div>}
        <div className="flex flex-wrap gap-2 items-center"><select name="status" defaultValue={i.status ?? ''} className="inp w-44" required><option value="" disabled>بررسی نشده</option><option value="OK">مناسب است</option><option value="IMPROVE">نیازمند بهبود</option><option value="NA">قابل اجرا نیست</option></select>
          <input name="note" defaultValue={i.note} placeholder="توضیح / اقدام اصلاحی" className="inp flex-1 min-w-56" /><button className="btn-ghost">ذخیره</button>
          {i.at && <span className="text-xs text-slate-400">{i.by} — {faDate(i.at)}</span>}</div></form>)}</div></div>)}</div></>}
  </>);
});

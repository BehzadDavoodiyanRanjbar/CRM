import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, hm } from '@/components/ui';
import { JalaliDateInput } from '@/components/jalali-date-input';
import { ConfirmButton } from '@/components/confirm-button';
import { canDo, todayOf } from '@/lib/dal/core';
import { addDaysJalali } from '@/lib/jalali';
import { loggableProjects, myTime, weekStartOf, weeklyLoad } from '@/lib/dal/time';
import { deleteTimeEntryAction, logTimeAction } from '../actions';

export default guarded(async function TimePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const today = todayOf(ctx);
  const week = weekStartOf(sp.w && /^\d{4}\/\d{2}\/\d{2}$/.test(sp.w) ? sp.w : today);
  const mine = await myTime(ctx, { from: week, to: addDaysJalali(week, 6)! });
  const projs = await loggableProjects(ctx);
  const lead = canDo(ctx, 'time.manage');
  const load = lead ? await weeklyLoad(ctx, week) : null;
  const prev = addDaysJalali(week, -7)!, next = addDaysJalali(week, 7)!;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><h1 className="text-xl font-bold">ساعت کار</h1>
      {canDo(ctx, 'time.rates') && <Link className="btn-ghost" href="/time/profitability">سودآوری پروژه‌ها</Link>}</div>
    <Flash sp={sp} />
    <form action={logTimeAction} className="card mb-4 flex flex-wrap gap-3 items-end">
      <input type="hidden" name="back" value="/time" />
      <div className="min-w-64 flex-1"><label className="lbl">پروژه</label><select name="projectId" className="inp" required defaultValue={sp.project ?? ''}><option value="" disabled>انتخاب کنید…</option>{projs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
      <div><label className="lbl">تاریخ (شمسی)</label><JalaliDateInput name="date" defaultValue={fa(today)} className="inp w-36" required /></div>
      <div><label className="lbl">مدت (مثل ۲:۳۰ یا ۲٫۵)</label><input name="duration" dir="ltr" className="inp w-28" required /></div>
      <div className="min-w-48 flex-1"><label className="lbl">شرح کار (اختیاری)</label><input name="note" className="inp" maxLength={300} /></div>
      <button className="btn">ثبت</button>
    </form>
    <div className="flex items-center gap-3 mb-2"><Link className="btn-ghost" href={`/time?w=${prev}`}>← هفته‌ی قبل</Link>
      <b>هفته‌ی {fa(mine.from)} تا {fa(mine.to)}</b><Link className="btn-ghost" href={`/time?w=${next}`}>هفته‌ی بعد →</Link>
      <span className="text-sm text-slate-600 mr-auto">جمع: <b>{hm(mine.total)}</b> ساعت</span></div>
    <div className="card overflow-x-auto mb-8"><table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">تاریخ</th><th className="p-2">پروژه</th><th className="p-2">مدت</th><th className="p-2">شرح</th><th /></tr></thead><tbody>
      {mine.entries.length === 0 && <tr><td colSpan={5} className="p-3 text-slate-500">در این هفته ساعتی ثبت نشده است.</td></tr>}
      {mine.entries.map((e) => <tr key={e.id} className="border-t"><td className="p-2 whitespace-nowrap">{fa(e.date)}</td><td className="p-2"><Link className="text-brand hover:underline" href={`/projects/${e.projectId}`}>{e.project}</Link></td><td className="p-2">{hm(e.minutes)}</td><td className="p-2 text-slate-600">{e.note ?? ''}</td>
        <td className="p-2"><form action={deleteTimeEntryAction}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="back" value={`/time?w=${week}`} /><ConfirmButton msg="این ردیف حذف شود؟" className="text-red-700 text-xs">حذف</ConfirmButton></form></td></tr>)}
    </tbody></table></div>
    {load && <>
      <h2 className="font-semibold text-lg mb-2">بار کاری نیروها در همین هفته</h2>
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">نام</th><th className="p-2">ظرفیت هفتگی</th><th className="p-2">ثبت‌شده</th><th className="p-2">درصد بار</th><th className="p-2">برنامه‌ی باقی‌مانده‌ی پروژه‌ها</th><th className="p-2">هفته‌ی لازم</th></tr></thead><tbody>
        {load.rows.map((r) => <tr key={r.userId} className="border-t"><td className="p-2">{r.name}</td><td className="p-2">{r.capacityMinutes ? hm(r.capacityMinutes) : <span className="text-slate-400">تعیین نشده</span>}</td><td className="p-2">{hm(r.weekMinutes)}</td>
          <td className={`p-2 ${r.loadPercent !== null && r.loadPercent > 100 ? 'text-red-700 font-semibold' : ''}`}>{r.loadPercent === null ? '—' : fa(r.loadPercent) + '٪'}</td><td className="p-2">{hm(r.remainingPlannedMinutes)}</td><td className="p-2">{fa(r.weeksToClear)}</td></tr>)}
      </tbody></table><p className="text-xs text-slate-500 mt-2">ظرفیت هفتگی هر نفر را مدیر در «کاربران» تعیین می‌کند. برنامه‌ریزی ساعت هر نفر برای هر پروژه در صفحه‌ی همان پروژه (کادر «زمان و بودجه») است.</p></div></>}
  </>);
});

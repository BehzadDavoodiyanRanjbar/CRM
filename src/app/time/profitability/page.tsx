import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa, hm, rial } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { profitability } from '@/lib/dal/time';

export default guarded(async function Profit() {
  const { ctx, wrap } = await pageCtx(); need(ctx, 'time.rates');
  const r = await profitability(ctx);
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">سودآوری پروژه‌ها</h1><Link className="btn-ghost" href="/time">← ساعت کار</Link></div>
    <p className="text-sm text-slate-600 mb-4">هزینه = ساعت ثبت‌شده هر نفر × نرخ ساعتی فعلی او (نرخ‌ها در «کاربران»). حاشیه = حق‌الزحمه منهای هزینه؛ حاشیه‌ی نقدی = مبلغ دریافت‌شده منهای هزینه. این هزینه فقط هزینه‌ی نیروی انسانی است و سربار موسسه را شامل نمی‌شود.</p>
    {r.usersWithoutRate > 0 && <div className="card text-sm text-amber-800 mb-3">برای {fa(r.usersWithoutRate)} نفر که ساعت ثبت کرده‌اند نرخ ساعتی تعیین نشده؛ هزینه‌ی آن‌ها صفر محاسبه شده است.</div>}
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-right text-slate-500"><th className="p-2">مشتری / پروژه</th><th className="p-2">ساعت</th><th className="p-2">بودجه‌ی ساعت</th><th className="p-2">حق‌الزحمه</th><th className="p-2">دریافتی</th><th className="p-2">هزینه‌ی ساعت‌ها</th><th className="p-2">حاشیه</th><th className="p-2">حق‌الزحمه به‌ازای ساعت</th></tr></thead><tbody>
      {r.rows.length === 0 && <tr><td colSpan={8} className="p-3 text-slate-500">هنوز ساعتی ثبت نشده است.</td></tr>}
      {r.rows.map((x) => <tr key={x.projectId} className="border-t"><td className="p-2"><Link className="text-brand hover:underline" href={`/projects/${x.projectId}`}>{x.customer} — {x.project}</Link></td>
        <td className={`p-2 ${x.budgetMinutes !== null && x.minutes > x.budgetMinutes ? 'text-red-700 font-semibold' : ''}`}>{hm(x.minutes)}</td><td className="p-2">{hm(x.budgetMinutes)}</td><td className="p-2">{rial(x.fee)}</td><td className="p-2">{rial(x.received)}</td><td className="p-2">{rial(x.costRial)}</td>
        <td className={`p-2 ${x.marginRial !== null && x.marginRial < 0 ? 'text-red-700 font-semibold' : ''}`}>{x.marginRial === null ? '—' : `${rial(x.marginRial)} (${fa(x.marginPercent)}٪)`}</td><td className="p-2">{rial(x.feePerHourRial)}</td></tr>)}
    </tbody>{r.rows.length > 0 && <tfoot><tr className="border-t font-semibold"><td className="p-2">جمع</td><td className="p-2">{hm(r.totals.minutes)}</td><td /><td className="p-2">{rial(r.totals.fee)}</td><td className="p-2">{rial(r.totals.received)}</td><td className="p-2">{rial(r.totals.cost)}</td><td className="p-2">{rial(r.totals.fee - r.totals.cost)}</td><td /></tr></tfoot>}</table></div>
  </>);
});

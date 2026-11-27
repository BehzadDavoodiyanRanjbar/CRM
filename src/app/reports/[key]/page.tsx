import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa } from '@/components/ui';
import { PrintButton } from '@/components/print-button';
import { BRAND } from '@/lib/brand';
import { REPORTS, buildReport, reportFilterOptions, reportHeader, reportSummary } from '@/lib/dal/reports';
import { cellText } from '@/lib/report-format';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { ReportDataTable } from './report-table';

type SP = Record<string, string | undefined>;

export default guarded(async function ReportPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<SP> }) {
  const { key } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const opts = await reportFilterOptions(ctx);
  const filters = { year: sp.year ? Number(sp.year) || null : null, teamId: sp.teamId || null, customerId: sp.customerId || null };
  const r = await buildReport(ctx, key, filters);
  const q = new URLSearchParams(Object.entries({ year: sp.year ?? '', teamId: sp.teamId ?? '', customerId: sp.customerId ?? '' }).filter(([, v]) => v)).toString();
  const keys = r.columns.map((c) => c.key);
  const query = parseTableQuery(sp, { sortable: keys, filterable: r.columns.filter((c) => c.kind === 'text').map((c) => c.key), defaultPageSize: 50 });
  const spec = Object.fromEntries(r.columns.map((c) => [c.key, { get: (row: Record<string, string | number | null>) => row[c.key], type: (c.kind === 'text' ? 'text' : 'number') as 'text' | 'number' }]));
  const res = runTableQuery(r.rows, query, spec, (row) => Object.values(row).filter((v) => v != null).join(' '));
  const rows = res.rows.map((row, i) => ({ ...row, _i: i }));
  const firm = REPORTS.find((x) => x.key === key)!; const hd = await reportHeader(ctx, filters); const sm = reportSummary(r);
  const printRows = r.rows.slice(0, 1000); const hasTotals = !!r.totals && r.rows.length > 0;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 print:hidden"><Link className="text-sm text-brand hover:underline" href="/reports">← همه‌ی گزارشات</Link>
      <div className="flex gap-2"><PrintButton /><a className="btn" href={`/api/reports/${key}${q ? `?${q}` : ''}`}>خروجی اکسل</a></div></div>
    <header className="rpt-head">
      <div className="flex items-start justify-between gap-4 border-b-[3px] border-brand pb-3 mb-3">
        <div><div className="text-xs text-slate-500">{hd.firm || BRAND.company} · گزارش مدیریتی</div><h1 className="text-2xl font-bold text-brand">{firm.title}</h1><div className="text-xs text-slate-500">{r.description}</div></div>
        <dl className="text-xs text-slate-600 leading-6 text-left shrink-0"><div>تاریخ تهیه: <b className="text-slate-900">{fa(r.today)}</b></div><div>تهیه‌کننده: <b className="text-slate-900">{hd.preparedBy || '—'}</b></div><div>دامنه: <b className="text-slate-900">{fa(hd.filterText)}</b></div></dl></div>
      <section aria-label="خلاصه مدیریتی" className="rpt-sum mb-4"><h2 className="text-sm font-bold text-brand mb-2">خلاصه مدیریتی</h2>
        <div className="grid gap-3 grid-cols-2 md:grid-cols-5 print:grid-cols-5">
          <div className="rpt-kpi"><div className="text-xs text-slate-500">تعداد ردیف</div><div className="text-xl font-bold">{fa(sm.count)}</div></div>
          {sm.cards.map((c) => <div key={c.label} className="rpt-kpi"><div className="text-xs text-slate-500">{c.label}</div><div className="text-xl font-bold">{cellText({ key: c.label, label: c.label, kind: c.kind }, c.value)}</div></div>)}</div></section>
    </header>
    <form className="card mb-4 flex flex-wrap items-end gap-3 print:hidden" method="get">
      <div><label className="lbl">سال</label><select name="year" defaultValue={sp.year ?? ''} className="inp w-32"><option value="">همه</option>{opts.years.map((y) => <option key={y} value={y}>{fa(y)}</option>)}</select></div>
      <div><label className="lbl">تیم</label><select name="teamId" defaultValue={sp.teamId ?? ''} className="inp w-44"><option value="">همه</option>{opts.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div><label className="lbl">مشتری</label><select name="customerId" defaultValue={sp.customerId ?? ''} className="inp w-56"><option value="">همه</option>{opts.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <button className="btn">اعمال فیلتر</button></form>
    <div className="print:hidden"><ReportDataTable columns={r.columns} rows={rows} total={res.total} query={{ ...query, page: res.page }} extraParams={{ year: sp.year, teamId: sp.teamId, customerId: sp.customerId }} /></div>
    <div className="hidden print:block"><table className="rpt-table"><thead><tr>{r.columns.map((c) => <th key={c.key} className={c.kind === 'text' ? '' : 'num'}>{c.label}</th>)}</tr></thead><tbody>{printRows.map((row, i) => <tr key={i}>{r.columns.map((c) => <td key={c.key} className={c.kind === 'text' ? '' : 'num'}>{cellText(c, row[c.key])}</td>)}</tr>)}</tbody>
      {hasTotals && <tfoot><tr>{r.columns.map((c, i) => <td key={c.key} className={c.kind === 'text' ? '' : 'num'}>{i === 0 ? 'جمع کل' : cellText(c, r.totals![c.key])}</td>)}</tr></tfoot>}</table></div>
    {r.totals && r.rows.length > 0 && <div className="card mt-3 print:hidden flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold"><span className="text-slate-500">جمع کل:</span>{r.columns.filter((c) => r.totals![c.key] !== undefined && r.totals![c.key] !== null && c.key !== r.columns[0].key).map((c) => <span key={c.key}>{c.label}: {cellText(c, r.totals![c.key])}</span>)}</div>}
    <section className="rpt-notes mt-4 text-xs text-slate-600"><h2 className="font-bold text-slate-800 mb-1">یادداشت‌ها و مبنای تهیه گزارش</h2><ul className="list-disc ps-5 leading-6"><li>{fa(r.rows.length)} ردیف — پیش‌نویس‌ها و آیتم‌های «خارج از قرارداد» در پیشرفت و شمارش‌ها نیامده‌اند.</li><li>داده‌ها زنده و بر پایه‌ی آنچه کاربر تهیه‌کننده اجازه‌ی دیدنش را دارد محاسبه شده است.</li>{r.rows.length > printRows.length && <li>در نسخه‌ی چاپی فقط {fa(printRows.length)} ردیف اول آمده است؛ برای همه‌ی ردیف‌ها خروجی اکسل بگیرید.</li>}</ul></section>
    <footer className="rpt-foot hidden print:flex"><span>{hd.firm || BRAND.company} — محرمانه، فقط برای استفاده‌ی داخلی</span><span>{fa(r.today)}</span></footer>
  </>);
});

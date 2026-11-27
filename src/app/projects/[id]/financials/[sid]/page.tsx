import { statementChecks } from '@/lib/dal/fin-statements';
import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, Stat, fa } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { getStatement, listRemarks, projectItemOptions } from '@/lib/dal/fin-statements';
import { canDo } from '@/lib/dal/core';
import { parseTableQuery, runTableQuery } from '@/lib/table-query';
import { addRemarkAction, deleteStatementAction, setRemarkStatusAction } from '../../../../actions';
import { LinesTable, type LineRow } from './lines-table';

const nf = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('fa-IR'));

export default guarded(async function StatementPage({ params, searchParams }: { params: Promise<{ id: string; sid: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id, sid } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const d = await getStatement(ctx, sid, sp.compare || null); const st = d.statement; const here = `/projects/${id}/financials/${sid}`; const hereC = sp.compare ? `${here}?compare=${encodeURIComponent(sp.compare)}` : here;
  const checks = await statementChecks(ctx, sid);
  const remarks = await listRemarks(ctx, sid); const items = await projectItemOptions(ctx, id);
  const cmp = d.compare; const lineByRemark = new Map<string, number>();
  for (const r of remarks) if (r.lineId && r.status === 'OPEN') lineByRemark.set(r.lineId, (lineByRemark.get(r.lineId) ?? 0) + 1);
  const keep = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v !== undefined && k !== 'line' && k !== 'ok' && k !== 'err') as [string, string][]).toString();
  const hrefFor = (lineId: string) => `${here}?${keep ? keep + '&' : ''}line=${lineId}#remark`;
  let all: LineRow[];
  if (cmp) {
    const byKey = new Map(d.lines.map((l) => [l.code ? `c:${l.code}` : `n:${l.name}`, l]));
    all = cmp.rows.map((r, i) => { const l = byKey.get(r.code ? `c:${r.code}` : `n:${r.name}`); return { id: l?.id ?? `x${i}`, rowNo: i, code: r.code ?? '', name: r.name, debit: null, credit: null, amount: r.current ?? 0, previous: r.previous, change: r.change, pct: r.pct, flag: r.flag ?? '', remarks: l ? lineByRemark.get(l.id) ?? 0 : 0, href: l ? hrefFor(l.id) : here }; });
  } else all = d.lines.map((l) => ({ id: l.id, rowNo: l.rowNo, code: l.code ?? '', name: l.name, debit: l.debit, credit: l.credit, amount: l.amount, previous: null, change: null, pct: null, flag: '', remarks: lineByRemark.get(l.id) ?? 0, href: hrefFor(l.id) }));
  const IDS = ['code', 'name', 'debit', 'credit', 'amount', 'previous', 'change', 'pct', 'flag'];
  const query = parseTableQuery(sp, { sortable: IDS, filterable: IDS, defaultPageSize: 50 });
  const res = runTableQuery(all, query, { code: { get: (r) => r.code }, name: { get: (r) => r.name }, debit: { get: (r) => r.debit, type: 'number' }, credit: { get: (r) => r.credit, type: 'number' }, amount: { get: (r) => r.amount, type: 'number' }, previous: { get: (r) => r.previous, type: 'number' }, change: { get: (r) => r.change, type: 'number' }, pct: { get: (r) => r.pct, type: 'number' }, flag: { get: (r) => r.flag, type: 'multiselect' } }, (r) => `${r.code} ${r.name}`);
  const selLine = sp.line ? d.lines.find((l) => l.id === sp.line) : null;
  const flagged = cmp ? cmp.rows.filter((r) => r.flag).length : 0;
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4"><div><h1 className="text-xl font-bold">{st.kindLabel} — پایان {fa(st.periodEnd)}{st.periodLabel ? ` (${fa(st.periodLabel)})` : ''}</h1>
      <div className="text-sm text-slate-600">{d.customer.name} — {fa(d.project.title)} — {st.software ?? 'نرم‌افزار نامشخص'} — {st.byClient ? 'ارسال‌شده توسط مشتری' : 'بارگذاری توسط موسسه'}</div></div>
      <div className="flex gap-2"><a className="btn-ghost" href={`/api/statement-files/${sid}`}>دریافت فایل اصلی</a><Link className="btn-ghost" href={`/projects/${id}/financials`}>بازگشت</Link></div></div><Flash sp={sp} />
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-4">
      <Stat label="تعداد ردیف" value={fa(st.rowCount)} />
      <Stat label="جمع بدهکار" value={nf(st.totalDebit)} /><Stat label="جمع بستانکار" value={nf(st.totalCredit)} />
      <Stat label="کنترل تراز" value={st.balanced === null ? '—' : st.balanced ? 'متوازن' : 'نامتوازن'} sub={st.balanced === false ? `اختلاف ${nf(Math.abs((st.totalDebit ?? 0) - (st.totalCredit ?? 0)))}` : undefined} /></div>
    <div className="card mb-4"><h2 className="font-semibold mb-2">کنترل خودکار دستیار</h2>
      {checks.length === 0 ? <p className="text-sm text-green-700">✓ مورد مشکوکی در ساختار فایل پیدا نشد (تراز، دوره، کدها و ردیف‌های تکراری یا منفی کنترل شد).</p> :
      <ul className="text-sm space-y-1">{checks.map((c, i) => <li key={i} className={c.level === 'ERROR' ? 'text-red-700' : c.level === 'WARN' ? 'text-amber-700' : 'text-slate-600'}>{c.level === 'ERROR' ? '⛔ ' : c.level === 'WARN' ? '⚠ ' : 'ℹ '}{c.message}</li>)}</ul>}
      <p className="text-xs text-slate-500 mt-2">این کنترل‌ها فقط ساختار فایل را می‌سنجند و جای رسیدگی حرفه‌ای را نمی‌گیرند.</p></div>
    {st.balanced === false && <div className="card mb-4 text-sm" style={{ borderColor: '#b91c1c' }}>جمع بدهکار و بستانکار برابر نیست؛ فایل ناقص یا سطرهای جمع/گروه با ردیف‌ها اشتباه گرفته شده باشد. فایل اصلی را کنترل کنید.</div>}
    <form method="get" className="card mb-4 flex flex-wrap items-end gap-3"><div><label className="lbl">مقایسه با دوره‌ی دیگر</label>
      <select name="compare" defaultValue={sp.compare ?? ''} className="inp w-72"><option value="">— بدون مقایسه —</option>{d.siblings.map((x) => <option key={x.id} value={x.id}>{x.kindLabel} — پایان {fa(x.periodEnd)}{x.periodLabel ? ` (${fa(x.periodLabel)})` : ''}</option>)}</select></div>
      <button className="btn-ghost">اعمال</button>{cmp && <span className="text-sm text-slate-600">{fa(flagged)} حساب هشداردار (حساب جدید، حذف‌شده یا تغییر ۳۰٪ و بیشتر)</span>}
      {d.siblings.length === 0 && <span className="text-xs text-slate-500">برای مقایسه، صورت هم‌نوع یک دوره‌ی دیگر همین مشتری را هم بارگذاری کنید.</span>}</form>
    <LinesTable rows={res.rows} total={res.total} query={{ ...query, page: res.page }} compare={!!cmp} flagOptions={[{ value: 'NEW', label: 'حساب جدید' }, { value: 'REMOVED', label: 'حذف‌شده' }, { value: 'BIG', label: 'تغییر زیاد' }]} />
    {canDo(ctx, 'fs.remark') && <form id="remark" action={addRemarkAction} className="card mt-6 grid gap-3 md:grid-cols-2"><input type="hidden" name="statementId" value={sid} /><input type="hidden" name="back" value={hereC} /><input type="hidden" name="lineId" value={selLine?.id ?? ''} />
      <h2 className="font-semibold md:col-span-2">ثبت ایراد / یادداشت بررسی {selLine ? <span className="text-sm font-normal text-slate-600">— روی ردیف «{selLine.code ? selLine.code + ' ' : ''}{selLine.name}» <Link className="text-brand" href={here + (keep ? `?${keep}` : '')}>(کل صورت)</Link></span> : <span className="text-sm font-normal text-slate-500">— روی کل صورت (برای ردیف خاص، از جدول «ثبت ایراد» را بزنید)</span>}</h2>
      <div className="md:col-span-2"><label className="lbl">متن ایراد</label><textarea name="text" className="inp" rows={2} required /></div>
      <div><label className="lbl">اتصال به آیتم چک‌لیست (اختیاری)</label><select name="itemId" className="inp" defaultValue=""><option value="">— بدون اتصال —</option>{items.map((x) => <option key={x.id} value={x.id}>{x.code ? `${x.code} — ` : ''}{x.title}</option>)}</select></div>
      <div className="self-end"><button className="btn">ثبت ایراد</button></div></form>}
    <div className="card mt-4"><h2 className="font-semibold mb-2">ایرادها و یادداشت‌ها ({fa(remarks.length)})</h2>
      {remarks.length === 0 ? <p className="text-sm text-slate-500">هنوز ایرادی ثبت نشده است.</p> : <table className="w-full"><thead><tr><th className="th">ثبت‌کننده</th><th className="th">ردیف</th><th className="th">ایراد</th><th className="th">آیتم چک‌لیست</th><th className="th">وضعیت</th><th className="th"></th></tr></thead><tbody>
        {remarks.map((r) => <tr key={r.id}><td className="td">{r.author}</td><td className="td">{r.lineLabel ?? 'کل صورت'}</td><td className="td">{r.text}</td><td className="td">{r.itemId ? <Link className="text-brand" href={`/items/${r.itemId}`}>{r.itemLabel}</Link> : '—'}</td>
          <td className="td">{r.status === 'OPEN' ? <span className="text-red-700">باز</span> : 'رفع شد'}</td>
          <td className="td">{canDo(ctx, 'fs.manage') && <form action={setRemarkStatusAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={hereC} /><input type="hidden" name="status" value={r.status === 'OPEN' ? 'RESOLVED' : 'OPEN'} /><button className="btn-ghost" style={{ minHeight: 28 }}>{r.status === 'OPEN' ? 'رفع شد' : 'بازگشایی'}</button></form>}</td></tr>)}</tbody></table>}</div>
    {canDo(ctx, 'fs.manage') && <form action={deleteStatementAction} className="mt-4"><input type="hidden" name="id" value={sid} /><input type="hidden" name="back" value={`/projects/${id}/financials`} /><ConfirmButton className="btn-danger" msg="این صورت مالی با ایرادهایش حذف شود؟">حذف این صورت مالی</ConfirmButton></form>}</>);
});

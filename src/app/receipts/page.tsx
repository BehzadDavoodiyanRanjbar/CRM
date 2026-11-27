import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial, Stat } from '@/components/ui';
import { JalaliDateInput } from '@/components/jalali-date-input';
import { listCustomers } from '@/lib/dal/crm';
import { todayOf } from '@/lib/dal/core';
import { AGING_BUCKETS, RECEIPT_METHODS, listReceipts, receivablesAging } from '@/lib/dal/receipts';
import { createReceiptAction } from '../receipt-actions';

export default guarded(async function Receipts({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const [list, aging, customers] = await Promise.all([listReceipts(ctx), receivablesAging(ctx), listCustomers(ctx)]);
  return wrap(<>
    <h1 className="text-xl font-bold mb-2">دریافت‌ها و مطالبات</h1><Flash sp={sp} />
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-5">
      <Stat label="جمع مطالبات باز (ریال)" value={rial(aging.total)} /><Stat label="تعداد دریافت‌ها" value={fa(list.length)} />
      <Stat label="جمع دریافت‌ها (ریال)" value={rial(list.reduce((n, x) => n + x.amount, 0))} /><Stat label="دریافتِ بدون تخصیص (ریال)" value={rial(list.reduce((n, x) => n + x.unallocated, 0))} sub="پیش‌دریافت / تخصیص‌نیافته" />
    </div>
    <form action={createReceiptAction} className="card grid gap-3 md:grid-cols-4 mb-6"><input type="hidden" name="back" value="/receipts" />
      <div className="md:col-span-2"><label className="lbl">مشتری</label><select name="customerId" className="inp" required><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div><label className="lbl">تاریخ دریافت (شمسی)</label><JalaliDateInput name="dateJalali" defaultValue={todayOf(ctx)} required /></div>
      <div><label className="lbl">مبلغ (ریال)</label><input name="amount" className="inp" dir="ltr" inputMode="numeric" required /></div>
      <div><label className="lbl">روش</label><select name="method" className="inp">{Object.entries(RECEIPT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><label className="lbl">شماره پیگیری / چک</label><input name="refNo" className="inp" dir="ltr" maxLength={80} /></div>
      <div className="md:col-span-2"><label className="lbl">توضیحات</label><input name="notes" className="inp" /></div>
      <label className="md:col-span-3 text-sm flex items-center gap-2"><input type="checkbox" name="auto" value="1" defaultChecked /> تخصیص خودکار به قدیمی‌ترین فاکتورهای باز مشتری</label>
      <div><button className="btn">ثبت دریافت</button></div></form>
    <h2 className="font-semibold mb-2">سن مطالبات (روز از تاریخ صدور فاکتور)</h2>
    <div className="card overflow-x-auto mb-6"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">مشتری</th>{AGING_BUCKETS.map((b) => <th key={b} className="th">{b}</th>)}<th className="th">جمع</th></tr></thead>
      <tbody>{aging.rows.map((r) => <tr key={r.customerId}><td className="td"><Link className="text-brand hover:underline" href={`/customers/${r.customerId}/ledger`}>{r.customer}</Link></td>{r.buckets.map((v, i) => <td key={i} className="td">{v ? rial(v) : '—'}</td>)}<td className="td font-semibold">{rial(r.total)}</td></tr>)}
        {aging.rows.length ? <tr className="font-semibold"><td className="td">جمع</td>{aging.totals.map((v, i) => <td key={i} className="td">{rial(v)}</td>)}<td className="td">{rial(aging.total)}</td></tr> : <tr><td className="td text-slate-500" colSpan={6}>مطالبه‌ی بازی وجود ندارد.</td></tr>}</tbody></table></div>
    <h2 className="font-semibold mb-2">فهرست دریافت‌ها</h2>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">تاریخ</th><th className="th">مشتری</th><th className="th">روش</th><th className="th">مبلغ</th><th className="th">تخصیص‌یافته</th><th className="th">بدون تخصیص</th><th className="th">پیگیری</th></tr></thead>
      <tbody>{list.map((x) => <tr key={x.id}><td className="td"><Link className="text-brand hover:underline" href={`/receipts/${x.id}`}>{fa(x.dateJalali)}</Link></td><td className="td">{x.customer}</td><td className="td">{RECEIPT_METHODS[x.method]}</td><td className="td">{rial(x.amount)}</td><td className="td">{rial(x.allocated)}</td><td className="td">{x.unallocated ? rial(x.unallocated) : '—'}</td><td className="td" dir="ltr">{fa(x.refNo ?? '—')}</td></tr>)}
        {!list.length && <tr><td className="td text-slate-500" colSpan={7}>هنوز دریافتی ثبت نشده است.</td></tr>}</tbody></table></div>
  </>);
});

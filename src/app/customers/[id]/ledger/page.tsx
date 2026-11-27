import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa, rial, Stat } from '@/components/ui';
import { customerLedger } from '@/lib/dal/receipts';

export default guarded(async function Ledger({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { ctx, wrap } = await pageCtx();
  const g = await customerLedger(ctx, id);
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">حساب مشتری — {g.customer.name}</h1><div className="flex gap-2"><Link href="/receipts" className="btn-ghost">ثبت دریافت</Link><Link href={`/customers/${id}`} className="btn-ghost">بازگشت</Link></div></div>
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-5"><Stat label="جمع فاکتورها (ریال)" value={rial(g.invoiced)} /><Stat label="جمع دریافت‌ها (ریال)" value={rial(g.received)} />
      <Stat label={g.balance >= 0 ? 'مانده بدهکار (ریال)' : 'مانده بستانکار (ریال)'} value={rial(Math.abs(g.balance))} /><Stat label="دریافت بدون تخصیص (ریال)" value={rial(g.unallocated)} /></div>
    <div className="card overflow-x-auto mb-6"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">تاریخ</th><th className="th">شرح</th><th className="th">بدهکار</th><th className="th">بستانکار</th><th className="th">مانده</th></tr></thead>
      <tbody>{g.entries.map((e) => <tr key={e.kind + e.id}><td className="td">{fa(e.dateJalali)}</td><td className="td"><Link className="text-brand hover:underline" href={`/${e.kind === 'invoice' ? 'invoices' : 'receipts'}/${e.id}`}>{e.label}</Link></td><td className="td">{e.debit ? rial(e.debit) : '—'}</td><td className="td">{e.credit ? rial(e.credit) : '—'}</td><td className="td font-semibold">{rial(e.balance)}</td></tr>)}
        {!g.entries.length && <tr><td className="td text-slate-500" colSpan={5}>گردشی ثبت نشده است.</td></tr>}</tbody></table></div>
    <h2 className="font-semibold mb-2">فاکتورهای باز</h2>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">فاکتور</th><th className="th">تاریخ</th><th className="th">مبلغ</th><th className="th">دریافت‌شده</th><th className="th">مانده</th></tr></thead>
      <tbody>{g.openInvoices.map((o) => <tr key={o.id}><td className="td"><Link className="text-brand hover:underline" href={`/invoices/${o.id}`}>{fa(o.serialNo)}</Link></td><td className="td">{fa(o.dateJalali)}</td><td className="td">{rial(o.total)}</td><td className="td">{rial(o.paid)}</td><td className="td">{rial(o.remaining)}</td></tr>)}
        {!g.openInvoices.length && <tr><td className="td text-slate-500" colSpan={5}>فاکتور بازی نیست.</td></tr>}</tbody></table></div>
  </>);
});

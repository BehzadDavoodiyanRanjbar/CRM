import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial, Stat } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { RECEIPT_METHODS, getReceipt, type ReceiptMethod } from '@/lib/dal/receipts';
import { deleteReceiptAction, setAllocationsAction } from '../../receipt-actions';

export default guarded(async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const g = await getReceipt(ctx, id); const r = g.receipt;
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">دریافت از {g.customer.name}</h1><div className="flex gap-2"><Link href={`/customers/${r.customerId}/ledger`} className="btn-ghost">حساب مشتری</Link><Link href="/receipts" className="btn-ghost">بازگشت</Link></div></div><Flash sp={sp} />
    <p className="text-sm text-slate-600 mb-3">{fa(r.dateJalali)} — {RECEIPT_METHODS[r.method as ReceiptMethod] ?? r.method}{r.refNo ? ` — پیگیری: ${fa(r.refNo)}` : ''}{r.notes ? ` — ${r.notes}` : ''}</p>
    <div className="grid gap-3 grid-cols-3 mb-5"><Stat label="مبلغ دریافت (ریال)" value={rial(r.amount)} /><Stat label="تخصیص‌یافته" value={rial(g.allocated)} /><Stat label="بدون تخصیص" value={rial(g.unallocated)} /></div>
    <form action={setAllocationsAction} className="card mb-4"><input type="hidden" name="id" value={id} />
      <h2 className="font-semibold mb-2">تخصیص به فاکتورها</h2>
      <table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">فاکتور</th><th className="th">تاریخ</th><th className="th">مبلغ کل</th><th className="th">مانده (بدون این دریافت)</th><th className="th">تخصیص از این دریافت (ریال)</th></tr></thead>
        <tbody>{g.open.map((o) => <tr key={o.id}><td className="td"><Link className="text-brand hover:underline" href={`/invoices/${o.id}`}>{fa(o.serialNo)}</Link></td><td className="td">{fa(o.dateJalali)}</td><td className="td">{rial(o.total)}</td><td className="td">{rial(o.remaining)}</td>
          <td className="td"><input name={`alloc_${o.id}`} defaultValue={o.current || ''} className="inp" dir="ltr" inputMode="numeric" style={{ maxWidth: 180 }} /></td></tr>)}
          {!g.open.length && <tr><td className="td text-slate-500" colSpan={5}>فاکتور بازی برای این مشتری وجود ندارد.</td></tr>}</tbody></table>
      <div className="flex gap-2 mt-3"><button className="btn">ذخیره تخصیص</button><button name="auto" value="1" className="btn-ghost">تخصیص خودکار (قدیمی‌ترین اول)</button></div></form>
    <form action={deleteReceiptAction}><input type="hidden" name="id" value={id} /><ConfirmButton className="btn-danger" msg="این دریافت و تخصیص‌های آن حذف شود؟">حذف دریافت</ConfirmButton></form>
  </>);
});

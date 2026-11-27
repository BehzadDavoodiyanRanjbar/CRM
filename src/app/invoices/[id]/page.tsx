import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa, rial } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { InvoiceEditor } from '@/components/invoice-editor';
import type { EditorState } from '@/lib/invoice/editor-state';
import { getInvoice, getTaxSettings, listInvoices, listProducts, refActions } from '@/lib/dal/invoices';
import { listCustomers } from '@/lib/dal/crm';
import { paymentsToForm } from '@/lib/invoice/payments';
import { jalaliToIso } from '@/lib/jalali';
import { todayOf } from '@/lib/dal/core';
import { SEND_STATUS } from '@/lib/invoice/types';
import { cancelInvoiceAction, deleteInvoiceAction, saveInvoiceAction } from '../../invoice-actions';
import { inquireInvoiceAction, sendInvoiceAction } from '../../moodian-actions';
import { moodianSettings } from '@/lib/dal/moodian';

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export default guarded(async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const g = await getInvoice(ctx, id); const st = await getTaxSettings(ctx); const vat = String(st.defaultVat);
  const customers = await listCustomers(ctx); const products = await listProducts(ctx);
  const r = g.invoice; const extra = g.extra as Record<string, unknown>;
  const { refTaxId, payments: payRows, ...rest } = extra;
  const initial: EditorState = {
    customerId: r.customerId, dateJalali: r.dateJalali, timeHM: r.timeHM, serialNo: str(r.serialNo), inty: r.inty, inp: r.inp, ins: r.ins, setm: r.setm, cap: str(r.cap), insp: str(r.insp),
    refInvoiceId: r.refInvoiceId ?? '', refTaxId: g.ref ? g.ref.taxId : str(refTaxId), notes: r.notes ?? '', projectId: r.projectId ?? '', contractId: r.contractId ?? '', extra: Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, str(v)])), payments: paymentsToForm(payRows) as unknown as EditorState['payments'],
    items: g.items.map((x) => ({ sstid: x.sstid, sstt: x.sstt, mu: x.mu ?? '', am: str(x.am), fee: str(x.fee), dis: str(x.dis), vra: str(x.vra), odr: str(x.odr), olr: str(x.olr), refSstid: x.refSstid ?? '' })),
  };
  const parties = Object.fromEntries(customers.map((c) => [c.id, { personType: c.personType, economicCode: c.economicCode, nationalId: c.nationalId, postalCode: c.postalCode, branchCode: c.branchCode, passportNo: c.passportNo }]));
  const refs = (await listInvoices(ctx)).filter((x) => x.id !== id && (x.status === 'SENT' || x.status === 'CONFIRMED')).map((x) => ({ id: x.id, label: `${x.serialNo} — ${x.customer} — ${x.dateJalali}`, ref: { id: x.id, serialNo: x.serialNo, taxId: x.taxNo ?? '', ins: x.ins, inty: x.inty, inp: x.inp, dateGregorian: jalaliToIso(x.dateJalali), sendStatus: x.status } }));
  const ms = await moodianSettings(ctx); const canSend = (r.sendStatus === 'READY' || r.sendStatus === 'REJECTED') && g.issues.every((x) => x.level !== 'error');
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">فاکتور شماره {fa(r.serialNo)} — {SEND_STATUS[r.sendStatus as 'DRAFT']}</h1><div className="flex gap-2">{refActions(r).correct && <Link href={`/invoices/new?ref=${id}&ins=2`} className="btn-ghost">اصلاحی</Link>}{refActions(r).ret && <Link href={`/invoices/new?ref=${id}&ins=4`} className="btn-ghost">برگشت از فروش</Link>}{refActions(r).cancel && <form action={cancelInvoiceAction}><input type="hidden" name="id" value={id} /><ConfirmButton msg="این فاکتور ابطال شود؟ یک فاکتور «ابطالی» ساخته می‌شود که باید ارسال شود.">ابطال</ConfirmButton></form>}<Link href={`/invoices/${id}/print`} className="btn" target="_blank">چاپ فاکتور</Link><Link href="/invoices" className="btn-ghost">بازگشت</Link></div></div><Flash sp={sp} />
    {g.taxNo && <p className="text-sm mb-1">شماره مالیاتی: <span dir="ltr" className="font-mono">{g.taxNo}</span></p>}
    {g.settlement.receivable && <div className="card mb-3 text-sm"><b>وضعیت تسویه:</b> {g.settlement.status === 'PAID' ? 'تسویه‌شده' : g.settlement.status === 'PARTIAL' ? 'تسویه‌ی بخشی' : 'تسویه‌نشده'} — دریافت‌شده {rial(g.settlement.paid)} از {rial(Number(r.tbill))} ریال، مانده {rial(g.settlement.remaining)}.{g.settlement.allocations.length > 0 && <ul className="mt-1 list-disc pr-5">{g.settlement.allocations.map((a) => <li key={a.receiptId}><Link className="text-brand hover:underline" href={`/receipts/${a.receiptId}`}>{fa(a.dateJalali)}</Link> — {rial(a.amount)} ریال</li>)}</ul>} <Link className="text-brand hover:underline mr-2" href="/receipts">ثبت دریافت</Link></div>}
    <div className="card mb-3 text-sm flex flex-wrap items-center gap-2">
      <b className={`rounded px-2 py-0.5 ${ms.env === 'prod' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>ارسال به مؤدیان — {ms.env === 'prod' ? 'محیط واقعی' : 'محیط آزمایشی (فاکتور واقعی نیست)'}</b>{r.sendEnv && <span className={r.sendEnv === 'prod' ? 'text-red-700' : 'text-yellow-700'}>ارسال‌شده در: {r.sendEnv === 'prod' ? 'محیط واقعی' : 'محیط آزمایشی'}</span>}
      {canSend && <form action={sendInvoiceAction}><input type="hidden" name="id" value={id} />{ms.env === 'prod' && <input type="hidden" name="confirmProd" value="1" />}<ConfirmButton className="btn" msg={ms.env === 'prod' ? 'این فاکتور در محیط «واقعی» به سازمان امور مالیاتی ارسال می‌شود و قابل برگشت نیست. ادامه؟' : 'فاکتور به سامانه‌ی آزمایشی مؤدیان ارسال شود؟'}>ارسال</ConfirmButton></form>}
      {r.sendStatus === 'SENT' && <form action={inquireInvoiceAction}><input type="hidden" name="id" value={id} /><button className="btn">استعلام نتیجه</button></form>}
      {!canSend && r.sendStatus !== 'SENT' && <span className="text-slate-600">{r.sendStatus === 'CONFIRMED' ? 'تأیید شده است.' : 'پس از رفع خطاهای بررسی، دکمه‌ی ارسال ظاهر می‌شود.'}</span>}
      {!ms.hasKey && <span className="text-amber-700">کلید ثبت نشده است — <Link href="/admin/tax" className="underline">تنظیمات مؤدیان</Link></span>}
    </div>
    {r.sendError && <p className="text-sm text-red-700 mb-2">خطای ارسال: {r.sendError}</p>}
    {r.superseded && <p className="text-sm text-amber-700 mb-2">این فاکتور با یک فاکتور اصلاحی/ابطالی جایگزین شده است.</p>}
    <InvoiceEditor id={id} initial={initial} customers={customers.map((c) => ({ id: c.id, name: c.name }))} parties={parties} products={products.map((p) => ({ sstid: p.sstid, title: p.title, mu: p.mu ?? '', vatRate: p.vatRate }))} refs={refs}
      seller={{ economicCode: st.economicCode, taxMemoryId: st.taxMemoryId, branchCode: st.branchCode || null }} todayGregorian={jalaliToIso(todayOf(ctx))} action={saveInvoiceAction} back={`/invoices/${id}`} locked={g.locked} defaultVat={vat} />
    {!g.locked && <form action={deleteInvoiceAction} className="mt-4"><input type="hidden" name="id" value={id} /><ConfirmButton className="btn-danger" msg="این فاکتور حذف شود؟">حذف فاکتور</ConfirmButton></form>}
    {g.json && <details className="card mt-4"><summary className="cursor-pointer font-semibold">JSON نهایی (برای بررسی مدیر)</summary><pre className="text-xs overflow-x-auto mt-2" dir="ltr">{JSON.stringify(g.json, null, 2)}</pre></details>}
  </>);
});

import { redirect } from 'next/navigation';
import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { InvoiceEditor } from '@/components/invoice-editor';
import { emptyItem, type EditorState } from '@/lib/invoice/editor-state';
import { draftFromContract, draftFromRef, getInvoice, getTaxSettings, listInvoices, listProducts, refKindName, type InvoiceForm, type RefKind } from '@/lib/dal/invoices';
import { DalError } from '@/lib/dal/core';
import { withParam } from '@/lib/session';
import { listCustomers } from '@/lib/dal/crm';
import { jalaliToIso } from '@/lib/jalali';
import { todayOf } from '@/lib/dal/core';
import { saveInvoiceAction } from '../../invoice-actions';

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
export default guarded(async function NewInvoice({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const st = await getTaxSettings(ctx); const vat = String(st.defaultVat);
  const kind = [2, 3, 4].includes(Number(sp.ins)) ? (Number(sp.ins) as RefKind) : null;
  let draft: InvoiceForm | null = null; let refSerial = '';
  if (sp.ref && kind) {
    try { draft = await draftFromRef(ctx, sp.ref, kind); refSerial = String((await getInvoice(ctx, sp.ref)).invoice.serialNo); }
    catch (e) { if (e instanceof DalError) redirect(withParam('/invoices', 'err', e.message)); throw e; }
  } else if (sp.contract) draft = await draftFromContract(ctx, sp.contract);
  const customers = await listCustomers(ctx); const products = await listProducts(ctx);
  // ساعت پیش‌فرض = همین الان (به وقت تهران)؛ ساعت آینده در سامانه‌ی مؤدیان پذیرفته نمی‌شود
  const nowHM = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
  const initial: EditorState = {
    customerId: draft?.customerId ?? sp.customer ?? '', dateJalali: draft ? String(draft.dateJalali) : todayOf(ctx), timeHM: kind && sp.ref && draft ? String(draft.timeHM ?? nowHM) : nowHM, serialNo: '', inty: draft ? Number(draft.inty) : 1, inp: draft ? Number(draft.inp) : 1, ins: draft ? Number(draft.ins) : 1, setm: draft ? Number(draft.setm) : 1, cap: draft?.cap === null || draft?.cap === undefined ? '' : String(draft.cap), insp: draft?.insp === null || draft?.insp === undefined ? '' : String(draft.insp), refInvoiceId: draft?.refInvoiceId ?? '', refTaxId: str(draft?.refTaxId), notes: '',
    projectId: draft?.projectId ?? '', contractId: draft?.contractId ?? '', extra: Object.fromEntries(Object.entries(draft?.extra ?? {}).filter(([k]) => k !== 'payments').map(([k, v]) => [k, str(v)])), payments: [],
    items: draft ? draft.items.map((i) => ({ ...emptyItem(vat, str(i.sstid)), sstt: str(i.sstt), mu: str(i.mu), fee: str(i.fee), vra: str(i.vra), am: str(i.am), dis: str(i.dis), odr: str(i.odr), olr: str(i.olr), refSstid: str(i.refSstid) })) : [emptyItem(vat, st.defaultSstid ?? '')],
  };
  const parties = Object.fromEntries(customers.map((c) => [c.id, { personType: c.personType, economicCode: c.economicCode, nationalId: c.nationalId, postalCode: c.postalCode, branchCode: c.branchCode, passportNo: c.passportNo }]));
  const refs = (await listInvoices(ctx)).filter((x) => x.status === 'SENT' || x.status === 'CONFIRMED').map((x) => ({ id: x.id, label: `${x.serialNo} — ${x.customer} — ${x.dateJalali}`, ref: { id: x.id, serialNo: x.serialNo, taxId: x.taxNo ?? '', ins: x.ins, inty: x.inty, inp: x.inp, dateGregorian: jalaliToIso(x.dateJalali), sendStatus: x.status } }));
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">{kind && sp.ref ? `فاکتور ${refKindName(kind)} — مرجع: سریال ${refSerial}` : 'فاکتور فروش جدید'}</h1><Flash sp={sp} />
    {kind === 2 && sp.ref && <p className="text-sm text-slate-600 mb-3">ردیف‌های فاکتور مرجع کپی شده‌اند. مقدارها را اصلاح کنید؛ افزودن ردیف تازه و تغییر نرخ مالیات مجاز نیست. بعد از ارسال، فاکتور مرجع «کنارگذاشته» می‌شود.</p>}
    {kind === 4 && sp.ref && <p className="text-sm text-slate-600 mb-3">ردیف‌های فاکتور مرجع کپی شده‌اند. مقدار هر ردیف را به <b>مقدار برگشتی</b> تغییر دهید (بیشتر از مقدار فاکتور مرجع نشود) و ردیف‌هایی را که برنمی‌گردند حذف کنید.</p>}
    {!st.economicCode && <p className="text-sm text-amber-700 mb-3">کد اقتصادی فروشنده هنوز در «تنظیمات مؤدیان» ثبت نشده است؛ فاکتور تا آن زمان به‌صورت پیش‌نویس می‌ماند.</p>}
    <InvoiceEditor initial={initial} customers={customers.map((c) => ({ id: c.id, name: c.name }))} parties={parties} products={products.map((p) => ({ sstid: p.sstid, title: p.title, mu: p.mu ?? '', vatRate: p.vatRate }))} refs={refs}
      seller={{ economicCode: st.economicCode, taxMemoryId: st.taxMemoryId, branchCode: st.branchCode || null }} todayGregorian={jalaliToIso(todayOf(ctx))} action={saveInvoiceAction} back={sp.ref && kind ? `/invoices/new?ref=${sp.ref}&ins=${kind}` : '/invoices/new'} defaultVat={vat} />
  </>);
});

import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { ConfirmButton } from '@/components/confirm-button';
import { JalaliDateInput } from '@/components/jalali-date-input';
import { listCustomers } from '@/lib/dal/crm';
import { getTaxSettings, listInvoices, refActions } from '@/lib/dal/invoices';
import { filterInvoices, invoiceTotals, isCounted } from '@/lib/invoice/list-filter';
import { INVOICE_PATTERNS, INVOICE_SUBJECTS, SEND_STATUS } from '@/lib/invoice/types';
import { inquirePendingAction, sendReadyAction } from '../moodian-actions';
import { InvoicesTable, type InvRow } from './invoices-table';

const KEYS = ['from', 'to', 'customer', 'inp', 'ins', 'status', 'serial'] as const;
const SIZES = [20, 50, 100];
const TYPE_FA: Record<number, string> = { 1: 'نوع یک', 2: 'نوع دو', 3: 'نوع سه' };
const num = (n: number) => fa(Math.abs(n).toLocaleString('en-US'));
const signed = (n: number) => (n < 0 ? '−' : '') + num(n);

export default guarded(async function Invoices({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const [all, customers, st] = await Promise.all([listInvoices(ctx), listCustomers(ctx), getTaxSettings(ctx)]);
  const f = Object.fromEntries(KEYS.map((k) => [k, (sp[k] ?? '').trim()]));
  const size = SIZES.includes(Number(sp.size)) ? Number(sp.size) : 50;
  const filtered = filterInvoices(all, f);
  const totals = invoiceTotals(filtered);
  const pages = Math.max(1, Math.ceil(filtered.length / size)); const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rows: InvRow[] = filtered.slice((page - 1) * size, page * size).map((x) => {
    const locked = x.status === 'SENT' || x.status === 'CONFIRMED';
    return {
      id: x.id, serial: fa(x.serialNo), date: fa(x.dateJalali), customerId: x.customerId, customer: x.customer,
      pattern: `${INVOICE_PATTERNS[x.inp] ?? x.inp} (${TYPE_FA[x.inty] ?? ''})`,
      subject: `${INVOICE_SUBJECTS[x.ins as 1] ?? x.ins}${x.superseded ? ' - کنارگذاشته' : ''}`,
      pre: x.pre, tax: x.tax, total: x.tbill, sign: x.ins === 4 ? -1 : 1, counted: isCounted(x),
      status: x.status, statusLabel: SEND_STATUS[x.status], taxNo: x.taxNo, sendError: x.sendError,
      receivable: x.receivable, paid: x.paid, remaining: Math.max(0, x.tbill - x.paid), settle: x.settle,
      canEdit: !locked, canDelete: !locked, canInquire: locked, hasJson: x.status !== 'DRAFT',
      canCorrect: refActions({ ...x, sendStatus: x.status }).correct, canReturn: refActions({ ...x, sendStatus: x.status }).ret, canCancel: refActions({ ...x, sendStatus: x.status }).cancel,
    };
  });
  const qs = (extra: Record<string, string | number>) => { const u = new URLSearchParams(); KEYS.forEach((k) => { if (f[k]) u.set(k, f[k]); }); u.set('size', String(size)); Object.entries(extra).forEach(([k, v]) => u.set(k, String(v))); return `?${u.toString()}`; };
  const exportQs = (fmt: string) => { const u = new URLSearchParams({ fmt }); KEYS.forEach((k) => { if (f[k]) u.set(k, f[k]); }); return `/api/invoices/export?${u.toString()}`; };
  const prod = st.env === 'prod';
  const readyCount = all.filter((x) => x.status === 'READY' && !x.superseded).length;
  const label = `جمع کل (${fa(totals.count)} صورتحساب: ${fa(totals.sales)} فروش، ${fa(totals.returns)} برگشت${totals.skipped ? ` - ${fa(totals.skipped)} مورد کنارگذاشته/ابطال/ردشده در جمع نیامده` : ''})`;

  return wrap(<>
    <Flash sp={sp} />
    <div className="card mb-4">
      <div className="flex items-center gap-2 mb-4">
        <h1 className="text-xl font-bold">فاکتورهای فروش</h1>
        <span className={`inv-chip border ${prod ? 'bg-red-50 text-red-700 border-red-300' : 'bg-amber-50 text-amber-700 border-amber-300'}`} title={prod ? 'ثبت رسمی در سامانه مؤدیان' : 'فاکتورها واقعی نیستند'}>{prod ? 'محیط واقعی' : 'محیط آزمایشی'}</span>
      </div>
      <form method="get" className="grid gap-2 items-end mb-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))' }}>
        <div><JalaliDateInput name="from" defaultValue={f.from} placeholder="از تاریخ" /></div>
        <div><JalaliDateInput name="to" defaultValue={f.to} placeholder="تا تاریخ" /></div>
        <select name="customer" defaultValue={f.customer} className="inp"><option value="">مشتری: همه</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="inp" defaultValue={f.inp} className="inp"><option value="">الگو: همه</option>{Object.entries(INVOICE_PATTERNS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="ins" defaultValue={f.ins} className="inp"><option value="">موضوع: همه</option>{Object.entries(INVOICE_SUBJECTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="status" defaultValue={f.status} className="inp"><option value="">وضعیت: همه</option>{Object.entries(SEND_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input name="serial" defaultValue={f.serial} className="inp" placeholder="سریال" inputMode="numeric" />
        <div className="flex gap-2"><button className="btn flex-1">جستجو</button>{KEYS.some((k) => f[k]) && <Link href="/invoices" className="btn-ghost">پاک‌سازی</Link>}</div>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/invoices/new" className="btn-ghost">+ فاکتور فروش</Link>
        <form action={sendReadyAction}><input type="hidden" name="back" value="/invoices" /><input type="hidden" name="confirmProd" value="1" />
          <ConfirmButton className="btn" msg={`${readyCount} فاکتور «آماده ارسال» به سامانه مؤدیان (${prod ? 'محیط واقعی — ثبت رسمی' : 'محیط آزمایشی'}) ارسال شود؟`}>ارسال آماده‌ها به سامانه{readyCount ? ` (${fa(readyCount)})` : ''}</ConfirmButton></form>
        <form action={inquirePendingAction}><input type="hidden" name="back" value="/invoices" /><button className="btn-ghost">استعلام ارسال‌شده‌ها</button></form>
        <a href="/api/invoices/export?fmt=json" className="btn-ghost">JSON آماده‌های ارسال</a>
        <a href={exportQs('csv')} className="btn-ghost">خروجی (CSV)</a>
        <a href={exportQs('xlsx')} className="btn-ghost">Excel</a>
        <details className="relative">
          <summary className="btn-ghost cursor-pointer list-none">چاپ از شماره تا شماره</summary>
          <form action="/invoices/print-range" method="get" target="_blank" className="absolute z-10 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg p-3 flex items-end gap-2 w-72 start-0">
            <div><label className="lbl">از سریال</label><input name="from" className="inp" inputMode="numeric" required /></div>
            <div><label className="lbl">تا سریال</label><input name="to" className="inp" inputMode="numeric" /></div>
            <button className="btn">چاپ</button></form>
        </details>
        <span className="flex-1" />
        <Link href="/invoices/logs" className="btn-ghost">گزارش ارسال‌ها</Link><Link href="/admin/tax" className="btn-ghost">تنظیمات مؤدیان</Link>
      </div>
      <p className="text-xs text-slate-500 mt-3">برای دیدن جمع چند صورتحساب روی ردیف آن‌ها کلیک کنید (دوباره کلیک = برداشتن). موارد برگشتی با علامت منفی می‌آیند؛ ابطال و ردشده در جمع نمی‌آیند.</p>
    </div>
    <div className="card">
      {!all.length ? <p className="text-slate-500 text-sm">هنوز فاکتوری ثبت نشده است. ابتدا «تنظیمات مؤدیان» را کامل کنید.</p>
        : <InvoicesTable rows={rows} here="/invoices" totals={{ label, pre: signed(totals.pre), tax: signed(totals.tax), total: signed(totals.total) }} />}
      <div className="flex items-center justify-between mt-3 text-sm">
        <div className="flex items-center gap-1">
          {page > 1 ? <Link className="rb" href={qs({ page: page - 1 })}>قبلی</Link> : <span className="rb off">قبلی</span>}
          {Array.from({ length: pages }, (_, i) => i + 1).filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 2).map((p, i, a) => <span key={p} className="flex items-center gap-1">{i > 0 && p - a[i - 1] > 1 && <span>…</span>}<Link href={qs({ page: p })} className={`rb ${p === page ? 'bg-blue-50 border-blue-400 text-brand' : ''}`}>{fa(p)}</Link></span>)}
          {page < pages ? <Link className="rb" href={qs({ page: page + 1 })}>بعدی</Link> : <span className="rb off">بعدی</span>}
        </div>
        <div className="flex items-center gap-2 text-slate-600">{SIZES.map((n) => <Link key={n} href={qs({ page: 1, size: n })} className={n === size ? 'font-bold text-brand' : 'hover:underline'}>{fa(n)} / صفحه</Link>)}</div>
      </div>
    </div>
  </>);
});

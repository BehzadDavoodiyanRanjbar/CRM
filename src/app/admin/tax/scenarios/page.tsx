import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { listCustomers } from '@/lib/dal/crm';
import { getTaxSettings, listInvoices, refActions } from '@/lib/dal/invoices';
import { SCENARIOS, SCENARIO_NOTE } from '@/lib/invoice/scenarios';
import { createScenarioAction } from '../../../invoice-actions';

export default guarded(async function Scenarios({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx(); need(ctx, 'invoice.manage');
  const st = await getTaxSettings(ctx); const customers = await listCustomers(ctx);
  const refs = (await listInvoices(ctx)).filter((r) => (r.sendEnv ?? 'sandbox') === 'sandbox' && refActions({ ins: Number(r.ins), inp: Number(r.inp), sendStatus: r.status, superseded: r.superseded }).cancel);
  const sandbox = st.env === 'sandbox';
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">سناریوهای آزمایشی سامانه مؤدیان (Sandbox)</h1><Link href="/admin/tax" className="btn-ghost">بازگشت</Link></div>
    <Flash sp={sp} />
    <p className="text-sm text-slate-600 mb-3">{SCENARIO_NOTE} پیش از کار با محیط واقعی، همه‌ی این سناریوها را یک بار روی محیط آزمایشی بفرستید و نتیجه را در «گزارش ارسال‌ها» ببینید.</p>
    {!sandbox && <div className="rounded p-3 mb-4 text-sm font-semibold bg-red-100 text-red-800">محیط فعال «واقعی» است؛ برای ساخت سناریو ابتدا در «تنظیمات مؤدیان» محیط را روی «آزمایشی» بگذارید.</div>}
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">کد</th><th className="th">سناریو</th><th className="th">توضیح</th><th className="th">ساخت پیش‌نویس</th></tr></thead><tbody>
      {SCENARIOS.map((x) => (
        <tr key={x.id} className="border-t"><td className="td font-bold" dir="ltr">{x.id}</td><td className="td">{x.title}</td><td className="td text-slate-600">{x.hint}</td>
          <td className="td"><form action={createScenarioAction} className="flex flex-wrap gap-2"><input type="hidden" name="scenario" value={x.id} />
            {x.needsRef
              ? <select name="refId" className="inp" required><option value="">فاکتور مرجع…</option>{refs.map((r) => <option key={r.id} value={r.id}>{fa(r.serialNo)} — {r.customer}</option>)}</select>
              : <select name="customerId" className="inp" required><option value="">مشتری…</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
            <button className="btn" disabled={!sandbox}>ساخت</button></form></td></tr>))}
    </tbody></table></div>
    {SCENARIOS.some((x) => x.needsRef) && refs.length === 0 && <p className="text-xs text-slate-500 mt-2">برای T6 تا T8 ابتدا یکی از فاکتورهای T1 تا T5 را به sandbox بفرستید و ارسال‌شده یا تأییدشده شود.</p>}
  </>);
});

import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { PrintButton } from '@/components/print-button';
import { fa } from '@/components/ui';
import { getInvoiceForPrint, listInvoices, unitTitles } from '@/lib/dal/invoices';
import { InvoiceSheet, PRINT_CSS } from '../print-sheet';

const MAX = 100;
const num = (v: string | undefined) => Number((v ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/\D/g, '')) || 0;

/** چاپ چند فاکتور پشت‌سرهم، از شماره‌ی سریال تا شماره‌ی سریال */
export default guarded(async function PrintRange({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx } = await pageCtx();
  const a = num(sp.from), b = num(sp.to) || a;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const picked = a ? (await listInvoices(ctx)).filter((x) => x.serialNo >= lo && x.serialNo <= hi).sort((x, y) => x.serialNo - y.serialNo) : [];
  const list = picked.slice(0, MAX);
  const units = await unitTitles(ctx);
  const sheets = await Promise.all(list.map((x) => getInvoiceForPrint(ctx, x.id)));
  return (<div className="pvwrap">
    <style>{PRINT_CSS}</style>
    <div className="noprint flex items-center gap-2 mb-3" style={{ width: '285mm', margin: '0 auto 12px' }}>
      {sheets.length > 0 && <PrintButton />}<Link href="/invoices" className="btn-ghost">بازگشت به فهرست</Link>
      <span className="text-sm">{sheets.length ? `${fa(sheets.length)} فاکتور از شماره‌ی ${fa(lo)} تا ${fa(hi)}${picked.length > MAX ? ` (فقط ${fa(MAX)} فاکتور اول چاپ می‌شود)` : ''}` : 'فاکتوری در این بازه پیدا نشد.'} برای چاپ: A4 افقی، «Headers and footers» خاموش.</span>
    </div>
    {sheets.map((g) => <InvoiceSheet key={g.invoice.id} g={g} units={units} />)}
  </div>);
});

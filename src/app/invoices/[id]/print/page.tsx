import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { PrintButton } from '@/components/print-button';
import { getInvoiceForPrint, unitTitles } from '@/lib/dal/invoices';
import { InvoiceSheet, PRINT_CSS } from '../../print-sheet';

export default guarded(async function InvoicePrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { ctx } = await pageCtx(); const g = await getInvoiceForPrint(ctx, id); const units = await unitTitles(ctx);
  return (<div className="pvwrap">
    <style>{PRINT_CSS}</style>
    <div className="noprint flex items-center gap-2 mb-3" style={{ width: '285mm', margin: '0 auto 12px' }}><PrintButton /><Link href={`/invoices/${id}`} className="btn-ghost">بازگشت به فاکتور</Link><span className="text-xs text-slate-600">برای چاپ: اندازه‌ی کاغذ A4 و حالت افقی (Landscape)، حاشیه «پیش‌فرض/کم»، گزینه‌ی «Headers and footers» خاموش.</span></div>
    <InvoiceSheet g={g} units={units} />
  </div>);
});

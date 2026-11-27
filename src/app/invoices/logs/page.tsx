import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa, faDate } from '@/components/ui';
import { listSendLogs } from '@/lib/dal/moodian';

const ACTION: Record<string, string> = { SEND: 'ارسال', INQUIRY: 'استعلام', TEST: 'آزمایش اتصال', KEY: 'کلید' };
export default guarded(async function SendLogs() {
  const { ctx, wrap } = await pageCtx(); const logs = await listSendLogs(ctx);
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">گزارش ارسال و استعلام مؤدیان</h1><Link href="/invoices" className="btn-ghost">بازگشت</Link></div>
    <p className="text-sm text-slate-600 mb-3">آخرین ۲۰۰ رویداد. کلید و توکن هرگز در این گزارش ثبت نمی‌شود.</p>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">زمان</th><th className="th">عملیات</th><th className="th">نتیجه</th><th className="th">فاکتور</th><th className="th">HTTP</th><th className="th">شماره پیگیری</th><th className="th">پیام</th></tr></thead>
      <tbody>{logs.map((l) => <tr key={l.id}><td className="td">{faDate(l.createdAt)}</td><td className="td">{ACTION[l.action] ?? l.action}</td><td className="td">{l.ok ? <span className="text-green-700">موفق</span> : <span className="text-red-700">ناموفق</span>}</td>
        <td className="td">{l.invoiceId ? <Link className="text-brand hover:underline" href={`/invoices/${l.invoiceId}`}>مشاهده</Link> : '—'}</td><td className="td">{fa(l.httpStatus)}</td><td className="td text-xs" dir="ltr">{l.referenceNumber ?? '—'}</td><td className="td text-xs">{l.message ?? ''}</td></tr>)}
        {!logs.length && <tr><td className="td text-slate-500" colSpan={7}>هنوز رویدادی ثبت نشده است.</td></tr>}</tbody></table></div>
  </>);
});

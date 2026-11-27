import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { faDate } from '@/components/ui';
import { myNotifications } from '@/lib/dal/notifications';
import { markNotificationsReadAction } from '../portal-actions';

export default guarded(async function Notifications() {
  const { ctx, wrap } = await pageCtx();
  const rows = await myNotifications(ctx);
  return wrap(<>
    <div className="flex items-center justify-between mb-4"><h1 className="text-xl font-bold">اعلان‌ها</h1><form action={markNotificationsReadAction}><input type="hidden" name="back" value="/notifications" /><button className="btn-ghost">همه را خوانده‌شده کن</button></form></div>
    <div className="space-y-2">{rows.length === 0 && <div className="card text-sm text-slate-500">اعلانی وجود ندارد.</div>}
      {rows.map((n) => <div key={n.id} className={`card ${n.read ? '' : 'border-brand'}`}><div className="flex justify-between gap-2"><div className="font-medium text-sm">{n.link ? <Link className="text-brand hover:underline" href={n.link}>{n.subject}</Link> : n.subject}</div><span className="text-xs text-slate-500 whitespace-nowrap">{faDate(n.createdAt)}</span></div>
        <p className="text-sm text-slate-600 whitespace-pre-line mt-1">{n.body}</p>
        {n.emailStatus === 'SENT' && <p className="text-xs text-green-700 mt-1">ایمیل هم ارسال شد</p>}{n.emailStatus === 'FAILED' && <p className="text-xs text-red-700 mt-1">ارسال ایمیل ناموفق بود (تنظیمات ایمیل را بررسی کنید)</p>}</div>)}</div></>);
});

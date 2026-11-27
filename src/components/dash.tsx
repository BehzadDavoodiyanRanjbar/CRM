import { Bar, Stat, fa, pct } from './ui';
import type { ProjectDashboard } from '@/lib/engine/evaluate';

export function DashboardView({ d, names }: { d: ProjectDashboard; names?: Record<string, string> }) {
  return (<div className="space-y-4">
    <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
      <Stat label="پیشرفت فیزیکی" value={pct(d.physical)} sub={`${fa(d.done)} از ${fa(d.total)} آیتم`} />
      <Stat label="پیشرفت وزنی" value={pct(d.weighted)} />
      <Stat label="پیشرفت تأییدشده" value={pct(d.approvedProgress)} sub="انجام‌شده و تأییدشده در کنترل کیفیت" />
      <Stat label="پیش‌نویس (منتشرنشده)" value={fa(d.draft)} />
    </div>
    <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
      <Stat label="⏰ عقب‌افتاده" value={fa(d.overdue)} /><Stat label="🚨 بحرانی" value={fa(d.critical)} /><Stat label="📎 نیازمند مدرک" value={fa(d.needsDocs)} />
      <Stat label="⏳ در انتظار سرپرست" value={fa(d.waitingSupervisor)} /><Stat label="⏳ در انتظار مدیر" value={fa(d.waitingManager)} />
    </div>
    {d.groups.length > 0 && <div className="card"><h3 className="font-semibold mb-3">پیشرفت به تفکیک گروه</h3><div className="space-y-3">
      {d.groups.map((g) => <div key={g.group}><div className="flex justify-between text-sm"><span>{g.group}</span><span>{pct(g.progress)} — وزن {pct(g.weight)}</span></div><Bar value={g.progress} /></div>)}</div></div>}
    {d.workload.length > 0 && <div className="card overflow-x-auto"><h3 className="font-semibold mb-3">بار کاری اعضا</h3><table className="w-full"><thead><tr><th className="th">مجری</th><th className="th">کل</th><th className="th">انجام‌شده</th><th className="th">عقب‌افتاده</th><th className="th">در انتظار تأیید</th></tr></thead><tbody>
      {d.workload.map((w) => <tr key={w.assigneeId ?? 'none'}><td className="td">{w.assigneeId ? names?.[w.assigneeId] ?? '—' : 'بدون مجری'}</td><td className="td">{fa(w.total)}</td><td className="td">{fa(w.done)}</td><td className="td">{fa(w.overdue)}</td><td className="td">{fa(w.waitingApproval)}</td></tr>)}</tbody></table></div>}
  </div>);
}

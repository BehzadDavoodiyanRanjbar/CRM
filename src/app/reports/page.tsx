import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { REPORTS, reportFilterOptions } from '@/lib/dal/reports';

export default guarded(async function ReportsIndex() {
  const { ctx, wrap } = await pageCtx();
  await reportFilterOptions(ctx); // permission check
  const groups = [...new Set(REPORTS.map((r) => r.group))];
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">گزارشات</h1>
    <p className="text-sm text-slate-600 mb-6">همه‌ی گزارش‌ها از داده‌های زنده ساخته می‌شوند و فقط شامل پروژه‌ها و مشتریانی است که شما به آن‌ها دسترسی دارید. هر گزارش را می‌توانید فیلتر، چاپ یا به اکسل تبدیل کنید.</p>
    {groups.map((g) => <section key={g} className="mb-6"><h2 className="font-semibold mb-2">{g}</h2>
      <div className="grid gap-3 md:grid-cols-3">{REPORTS.filter((r) => r.group === g).map((r) => (
        <Link key={r.key} href={`/reports/${r.key}`} className="card hover:border-brand block"><div className="font-semibold text-brand mb-1">{r.title}</div><div className="text-sm text-slate-600">{r.description}</div></Link>))}</div></section>)}
  </>);
});

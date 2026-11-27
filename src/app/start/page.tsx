import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa } from '@/components/ui';
import { onboardingStatus } from '@/lib/dal/onboarding';

export default guarded(async function StartPage() {
  const { ctx, wrap } = await pageCtx();
  const s = await onboardingStatus(ctx);
  const next = s.steps.find((x) => !x.done && !x.optional);
  return wrap(<>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h1 className="text-xl font-bold">شروع کار: راه‌اندازی موسسه</h1>
      <Link className="btn-ghost" href="/guide/index.html#quickstart" target="_blank">راهنمای تصویری</Link></div>
    <p className="text-sm text-slate-600 mb-4">این مراحل را به ترتیب انجام دهید. هر مرحله وقتی کارش انجام شد خودکار تیک می‌خورد؛ لازم نیست چیزی را دستی علامت بزنید. مراحل «اختیاری» را می‌توانید بعداً انجام دهید.</p>
    <div className="card mb-4">
      <div className="flex justify-between text-sm mb-1"><span>{s.complete ? 'همه‌ی مراحل اصلی انجام شد 🎉' : 'پیشرفت راه‌اندازی'}</span><b>{fa(s.done)} از {fa(s.total)}</b></div>
      <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-brand" style={{ width: `${(s.done / s.total) * 100}%` }} /></div>
    </div>
    <ol className="space-y-3">
      {s.steps.map((x, i) => (
        <li key={x.key} id={x.key} className={`card flex gap-4 items-start ${x.done ? 'opacity-70' : ''} ${next?.key === x.key ? 'ring-2 ring-brand' : ''}`}>
          <span className={`flex-none w-9 h-9 rounded-full flex items-center justify-center font-bold ${x.done ? 'bg-green-600 text-white' : 'bg-slate-200 text-slate-700'}`} aria-label={x.done ? 'انجام شد' : 'انجام نشده'}>{x.done ? '✓' : fa(i + 1)}</span>
          <div className="flex-1">
            <div className="font-semibold">{x.title}{x.optional && <span className="mr-2 text-xs font-normal text-slate-500">(اختیاری)</span>}</div>
            <p className="text-sm text-slate-600 mt-1">{x.why}</p>
          </div>
          {!x.done && <Link className="btn flex-none" href={x.href}>{next?.key === x.key ? 'شروع' : 'برو'}</Link>}
        </li>))}
    </ol>
  </>);
});

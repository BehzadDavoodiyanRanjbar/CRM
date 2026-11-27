import { guarded, pageCtx } from '@/components/page';
import { need } from '@/lib/dal/core';
import { Flash, fa } from '@/components/ui';
import { getWeights } from '@/lib/dal/weights';
import { saveWeightsAction } from '../../actions';

export default guarded(async function Weights({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  need(ctx, 'team.manage');
  const w = await getWeights(ctx);
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">وزن گروه‌ها (برای پیشرفت وزنی)</h1>
    <p className="text-sm text-slate-600 mb-4">مجموع وزن‌ها باید دقیقاً ۱۰۰ باشد. مقادیر پیش‌فرض از فایل چک‌لیست حسابداری گرفته شده است.</p><Flash sp={sp} />
    <form action={saveWeightsAction} className="card max-w-md space-y-3">
      {Object.entries(w).map(([k, v]) => (<div key={k} className="flex items-center justify-between gap-3"><label className="text-sm">{k}</label><input name={`w:${k}`} defaultValue={fa(Math.round(v * 1000) / 10)} className="inp w-24" inputMode="decimal" /></div>))}
      <button className="btn">ذخیره</button></form></>);
});

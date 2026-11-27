import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { fa } from '@/components/ui';
import { listSets, searchItems } from '@/lib/dal/templates';
import { LEGAL_NOTE } from '@/lib/labels';
import { canDo } from '@/lib/dal/core';

export default guarded(async function Templates({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const sets = await listSets(ctx);
  const catOf = (x: (typeof sets)[number]) => (x.tenantId === null ? 'کتابخانه‌ی رسمی (مرجع)' : typeof x.params.category === 'string' && x.params.category ? `چک‌لیست‌های موسسه — ${x.params.category}` : 'قالب‌های ذخیره‌شده‌ی موسسه');
  const groups = [...new Set(sets.map(catOf))].sort((a, b) => Number(a.startsWith('کتابخانه')) ? -1 : Number(b.startsWith('کتابخانه')) ? 1 : a.localeCompare(b, 'fa')).map((name) => ({ name, sets: sets.filter((x) => catOf(x) === name) }));
  const hits = sp.q ? (await searchItems(ctx, sp.q)) : [];
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">کتابخانه‌ی قالب‌ها</h1>{(canDo(ctx, 'template.manage') || canDo(ctx, 'template.request')) && <div className="flex gap-2">{canDo(ctx, 'template.manage') && <Link href="/templates/import" className="btn-ghost">افزودن چک‌لیست از اکسل</Link>}<Link href="/templates/custom" className="btn">{canDo(ctx, 'template.manage') ? '+ چک‌لیست اختصاصی موسسه' : 'چک‌لیست اختصاصی / درخواست از مدیر'}</Link></div>}</div>
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">{LEGAL_NOTE}</div>
    <form className="mb-4 flex gap-2"><input name="q" defaultValue={sp.q} placeholder="جستجو در همه‌ی آیتم‌ها" className="inp max-w-md" /><button className="btn-ghost">جستجو</button></form>
    {sp.q && <div className="card mb-6 overflow-x-auto"><h2 className="font-semibold mb-2">نتایج جستجو ({fa(hits.length)})</h2><table className="w-full"><tbody>{hits.map((h) => <tr key={h.itemId}><td className="td"><Link className="text-brand hover:underline" href={`/templates/module/${h.moduleId}?q=${encodeURIComponent(sp.q ?? "")}`}>{h.title}</Link></td><td className="td text-slate-500">{h.setName} / {h.moduleCode}</td></tr>)}</tbody></table></div>}
    {groups.map((g) => <section key={g.name} className="mb-6"><h2 className="font-semibold mb-2">{g.name}</h2><div className="grid gap-4 md:grid-cols-2">{g.sets.map((s) => <Link key={s.id} href={`/templates/${s.id}`} className="card hover:border-brand block"><div className="font-semibold">{s.name}{s.tenantId ? ' (قالب موسسه)' : ''}</div><div className="text-sm text-slate-600 mt-1">{fa(s.moduleCount)} ماژول — {fa(s.itemCount)} آیتم{s.params.custom ? '' : ` — نسخه ${fa(s.version)}`}</div>{s.moduleCount === 0 && !s.params.custom && <div className="text-xs text-amber-700 mt-1">این مجموعه هنوز خالی است (فایل درست باید در پوشه‌ی reference قرار گیرد).</div>}</Link>)}</div></section>)}</>);
});

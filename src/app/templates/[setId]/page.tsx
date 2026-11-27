import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { getSet } from '@/lib/dal/templates';
import { listCategories } from '@/lib/dal/custom-templates';
import { LEGAL_NOTE } from '@/lib/labels';
import { ConfirmButton } from '@/components/confirm-button';
import { canDo } from '@/lib/dal/core';
import { addCustomModuleAction, deleteCustomModuleAction, deleteCustomSetAction, updateCustomSetAction } from '../../actions';

export default guarded(async function SetPage({ params, searchParams }: { params: Promise<{ setId: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { setId } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const g = await getSet(ctx, setId);
  const custom = g.set.params.custom === true; const edit = custom && canDo(ctx, 'template.manage');
  const cats = custom ? (await listCategories(ctx)) : [];
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">{g.set.name}</h1><Link href={custom ? '/templates/custom' : '/templates'} className="btn-ghost">بازگشت</Link></div><Flash sp={sp} />
    {!custom && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">{LEGAL_NOTE}</div>}
    {custom && <div className="text-sm text-slate-600 mb-3">دسته‌بندی: <b>{String(g.set.params.category || 'بدون دسته')}</b></div>}
    {custom && !edit && g.set.params.instructions ? <div className="card mb-4 text-sm whitespace-pre-line"><b>دستورالعمل کلی:</b> {String(g.set.params.instructions)}</div> : null}
    {edit && <form action={updateCustomSetAction} className="card mb-4 grid gap-3 md:grid-cols-2"><input type="hidden" name="id" value={g.set.id} /><h2 className="font-semibold md:col-span-2">مشخصات چک‌لیست</h2>
      <label className="text-sm">نام<input name="name" required defaultValue={g.set.name} className="inp mt-1" /></label>
      <label className="text-sm">دسته‌بندی<input name="category" list="cats" defaultValue={String(g.set.params.category ?? '')} className="inp mt-1" /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label className="text-sm md:col-span-2">دستورالعمل کلی برای کارمندان<textarea name="instructions" rows={3} defaultValue={String(g.set.params.instructions ?? '')} className="inp mt-1" /></label>
      <div className="md:col-span-2"><button className="btn">ذخیره</button></div></form>}
    <div className="card overflow-x-auto mb-4"><table className="w-full"><thead><tr><th className="th">کد</th><th className="th">{custom ? 'بخش' : 'ماژول'}</th><th className="th">آیتم‌ها</th>{edit && <th className="th" />}</tr></thead><tbody>
      {g.modules.length === 0 && <tr><td className="td text-slate-500" colSpan={4}>این مجموعه خالی است.</td></tr>}
      {g.modules.map((m) => <tr key={m.id}><td className="td whitespace-nowrap">{m.code}</td><td className="td"><Link className="text-brand hover:underline" href={`/templates/module/${m.id}`}>{m.title}</Link></td><td className="td">{fa(m.itemCount)}</td>
        {edit && <td className="td"><form action={deleteCustomModuleAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="setId" value={g.set.id} /><ConfirmButton msg="این بخش و همه‌ی آیتم‌هایش حذف شود؟">حذف</ConfirmButton></form></td>}</tr>)}</tbody></table></div>
    {edit && <form action={addCustomModuleAction} className="card mb-4 grid gap-3"><input type="hidden" name="setId" value={g.set.id} /><h2 className="font-semibold">افزودن بخش</h2>
      <label className="text-sm">عنوان بخش<input name="title" required maxLength={200} className="inp mt-1" placeholder="مثلاً: مستندات ثبت‌نام و مجوزها" /></label>
      <label className="text-sm">دستورالعمل کلی این بخش (اختیاری)<textarea name="instructions" rows={3} className="inp mt-1" /></label>
      <div><button className="btn">افزودن بخش</button></div></form>}
    {edit && <form action={deleteCustomSetAction}><input type="hidden" name="id" value={g.set.id} /><ConfirmButton msg="کل این چک‌لیست اختصاصی حذف شود؟ چک‌لیست‌های ساخته‌شده در پروژه‌ها دست نمی‌خورد.">حذف کل چک‌لیست</ConfirmButton></form>}</>);
});

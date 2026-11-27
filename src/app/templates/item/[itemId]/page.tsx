import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { AttachEditor } from '@/components/guide';
import { ConfirmButton } from '@/components/confirm-button';
import { columnsText, getCustomItem } from '@/lib/dal/custom-templates';
import { addGuideFileAction, deleteCustomItemAction, removeGuideFileAction, updateCustomItemAction } from '../../../actions';

export default guarded(async function CustomItemPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const { itemId } = await params; const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const i = await getCustomItem(ctx, itemId);
  const here = `/templates/item/${itemId}`;
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">ویرایش آیتم {i.code ?? ''}</h1><Link href={`/templates/module/${i.moduleId}`} className="btn-ghost">بازگشت به بخش</Link></div><Flash sp={sp} />
    <form action={updateCustomItemAction} className="card mb-4 grid gap-3 md:grid-cols-2"><input type="hidden" name="id" value={i.id} />
      <label className="text-sm md:col-span-2">عنوان آیتم<input name="title" required defaultValue={i.title} maxLength={500} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">توضیح<textarea name="subtitle" rows={2} defaultValue={i.subtitle ?? ''} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">دستورالعمل برای کارمند<textarea name="instruction" rows={5} defaultValue={i.instruction} className="inp mt-1" /></label>
      <label className="text-sm">نقش مسئول<input name="role" defaultValue={i.role ?? ''} className="inp mt-1" /></label>
      <label className="text-sm">اولویت<input name="priority" defaultValue={i.priority ?? ''} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">مرجع<input name="legalRef" defaultValue={i.legalRef ?? ''} className="inp mt-1" /></label>
      <label className="text-sm md:col-span-2">ستون‌های ورودی دلخواه (هر خط یک ستون؛ فهرست انتخابی: <code>نتیجه | قبول، رد</code>)<textarea name="columns" rows={4} defaultValue={columnsText(i.columns)} className="inp mt-1" /></label>
      <div className="md:col-span-2 text-xs text-slate-500">تغییر آیتم فقط روی چک‌لیست‌هایی که از این پس ساخته می‌شوند اثر دارد؛ چک‌لیست‌های فعلی پروژه‌ها نسخه‌ی خودشان را نگه می‌دارند.</div>
      <div className="md:col-span-2"><button className="btn">ذخیره</button></div></form>
    <div className="card mb-4"><AttachEditor list={i.attachments} kind="item" id={i.id} back={here} add={addGuideFileAction} remove={removeGuideFileAction} /></div>
    <form action={deleteCustomItemAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="moduleId" value={i.moduleId} /><ConfirmButton msg="این آیتم حذف شود؟">حذف آیتم</ConfirmButton></form></>);
});

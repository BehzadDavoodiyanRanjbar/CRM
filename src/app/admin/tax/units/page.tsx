import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { listUnits } from '@/lib/dal/invoices';
import { ConfirmButton } from '@/components/confirm-button';
import { deleteUnitAction, importUnitsAction, saveUnitAction } from '../../../invoice-actions';

export default guarded(async function Units({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx(); need(ctx, 'invoice.manage');
  const units = await listUnits(ctx);
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">واحدهای اندازه‌گیری مؤدیان</h1><Link href="/admin/tax" className="btn-ghost">بازگشت</Link></div>
    <Flash sp={sp} />
    <p className="text-sm text-slate-600 mb-3">کد و عنوان واحدها را از فهرست رسمی سازمان امور مالیاتی وارد کنید؛ برنامه کدی را حدس نمی‌زند. این فهرست برای انتخاب واحد کالا/خدمت و چاپ عنوان واحد در فاکتور استفاده می‌شود. کدهای ثبت‌نشده در فاکتور چاپی به‌صورت «(کد ...)» دیده می‌شوند.</p>
    <form action={importUnitsAction} className="card grid gap-3 mb-4" encType="multipart/form-data">
      <h2 className="font-semibold">ورود گروهی</h2>
      <div><label className="lbl">فایل اکسل (xlsx) یا CSV — ستون اول کد، ستون دوم عنوان</label><input type="file" name="file" accept=".xlsx,.csv,.txt" className="inp" /></div>
      <div><label className="lbl">یا متن را اینجا بچسبانید (هر سطر: کد، عنوان — از اکسل هم می‌توان کپی کرد)</label><textarea name="text" rows={5} className="inp" dir="rtl" placeholder={'1627\tعدد\n164\tکیلوگرم'} /></div>
      <div><button className="btn">وارد کردن</button> <span className="text-xs text-slate-500">کد تکراری فقط عنوانش به‌روز می‌شود.</span></div></form>
    <form action={saveUnitAction} className="card grid gap-3 md:grid-cols-4 mb-4">
      <div><label className="lbl">کد (عدد)</label><input name="code" className="inp" dir="ltr" inputMode="numeric" maxLength={8} required /></div>
      <div className="md:col-span-2"><label className="lbl">عنوان</label><input name="title" className="inp" maxLength={200} required /></div>
      <div className="self-end"><button className="btn">افزودن / به‌روزرسانی</button></div></form>
    <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-slate-500 text-xs"><th className="th">کد</th><th className="th">عنوان</th><th /></tr></thead><tbody>
      {units.map((u) => <tr key={u.id} className="border-t"><td className="td" dir="ltr">{fa(u.code)}</td><td className="td">{u.title}</td>
        <td className="td"><form action={deleteUnitAction}><input type="hidden" name="id" value={u.id} /><ConfirmButton msg="این واحد حذف شود؟">حذف</ConfirmButton></form></td></tr>)}
      {!units.length && <tr><td className="td text-slate-500" colSpan={3}>هنوز واحدی وارد نشده است (فعلاً چند کد رایج مثل ۱۶۲۷=عدد، ۱۶۴=کیلوگرم داخلی است).</td></tr>}
    </tbody></table></div>
  </>);
});

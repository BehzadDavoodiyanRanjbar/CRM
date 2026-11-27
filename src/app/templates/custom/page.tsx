import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash, fa } from '@/components/ui';
import { listSets } from '@/lib/dal/templates';
import { listCategories } from '@/lib/dal/custom-templates';
import { canDo } from '@/lib/dal/core';
import { createCustomSetAction, requestCustomChecklistAction } from '../../actions';

export default guarded(async function CustomHome({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  const mgr = canDo(ctx, 'template.manage');
  const sets = (await listSets(ctx)).filter((x) => x.tenantId !== null && x.params.custom === true);
  const cats = await listCategories(ctx);
  const byCat = [...new Set(sets.map((x) => String(x.params.category || 'بدون دسته')))].sort((a, b) => a.localeCompare(b, 'fa'));
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">چک‌لیست‌های اختصاصی موسسه</h1><Link href="/templates" className="btn-ghost">بازگشت</Link></div><Flash sp={sp} />
    <p className="text-sm text-slate-600 mb-4">چک‌لیست‌های مخصوص موسسه‌ی خودتان را با نام و دسته‌بندی دلخواه بسازید، برای کارمندان دستورالعمل و پیوست بگذارید و سپس مثل قالب‌های آماده در ساخت چک‌لیست پروژه از آن‌ها استفاده کنید.</p>
    {mgr && <form action={createCustomSetAction} className="card mb-6 grid gap-3 md:grid-cols-2"><h2 className="font-semibold md:col-span-2">چک‌لیست اختصاصی جدید</h2>
      <label className="text-sm">نام چک‌لیست<input name="name" required maxLength={200} className="inp mt-1" placeholder="مثلاً: کنترل پرونده‌های مالیات بر ارزش افزوده" /></label>
      <label className="text-sm">دسته‌بندی (تایپ کنید یا از فهرست انتخاب کنید)<input name="category" list="cats" maxLength={80} className="inp mt-1" placeholder="مثلاً: کنترل کیفیت داخلی" /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label className="text-sm md:col-span-2">دستورالعمل کلی برای کارمندان (اختیاری؛ در صفحه‌ی همه‌ی آیتم‌های این چک‌لیست دیده می‌شود)<textarea name="instructions" rows={3} maxLength={5000} className="inp mt-1" /></label>
      <div className="md:col-span-2"><button className="btn">ساخت چک‌لیست</button></div></form>}
    {!mgr && <form action={requestCustomChecklistAction} className="card mb-6 space-y-3"><h2 className="font-semibold">درخواست چک‌لیست اختصاصی از مدیر موسسه</h2>
      <p className="text-sm text-slate-600">ساخت و ویرایش چک‌لیست اختصاصی با مدیر موسسه است. درخواست خود را بنویسید تا برای مدیر اعلان (و در صورت تنظیم ایمیل، ایمیل) ارسال شود.</p>
      <label className="text-sm block">عنوان درخواست<input name="title" required maxLength={200} className="inp mt-1" /></label>
      <label className="text-sm block">توضیح (بخش‌ها، آیتم‌ها و دستورالعمل مورد نیاز)<textarea name="note" rows={4} maxLength={3000} className="inp mt-1" /></label>
      <button className="btn">ارسال درخواست برای مدیر</button></form>}
    {sets.length === 0 && <div className="card text-sm text-slate-500">هنوز چک‌لیست اختصاصی ساخته نشده است.</div>}
    {byCat.map((c) => <section key={c} className="mb-6"><h2 className="font-semibold mb-2">{c}</h2><div className="grid gap-4 md:grid-cols-2">{sets.filter((x) => String(x.params.category || 'بدون دسته') === c).map((x) => <Link key={x.id} href={`/templates/${x.id}`} className="card hover:border-brand block"><div className="font-semibold">{x.name}</div><div className="text-sm text-slate-600 mt-1">{fa(x.moduleCount)} بخش — {fa(x.itemCount)} آیتم</div></Link>)}</div></section>)}</>);
});

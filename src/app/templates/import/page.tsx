import Link from 'next/link';
import { guarded, pageCtx } from '@/components/page';
import { Flash } from '@/components/ui';
import { need } from '@/lib/dal/core';
import { listCategories } from '@/lib/dal/custom-templates';
import { importChecklistAction, installVatChecklistAction, installTaxChecklistAction } from '../../checklist-import-actions';

export default guarded(async function ImportChecklist({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx(); need(ctx, 'template.manage');
  const cats = await listCategories(ctx);
  return wrap(<>
    <div className="flex items-center justify-between mb-2"><h1 className="text-xl font-bold">افزودن چک‌لیست از فایل اکسل</h1><Link href="/templates" className="btn-ghost">بازگشت</Link></div><Flash sp={sp} />
    <div className="card mb-6 border-r-4" style={{ borderRightColor: 'var(--brand, #1f4e79)' }}>
      <h2 className="font-semibold mb-1">چک‌لیست آماده: اظهارنامه‌ی ارزش افزوده‌ی فصلی (دسته‌ی حسابداری)</h2>
      <p className="text-sm leading-7 mb-2">۸ بخش از آماده‌سازی تا ارسال و بایگانی، همراه با مرحله‌ی مغایرت‌گیری سامانه‌ی مودیان با حسابداری (بدون هوش مصنوعی). با یک کلیک ساخته می‌شود و بعد قابل ویرایش است؛ یا فایل اکسل آن را دانلود و ویرایش کنید.</p>
      <form action={installVatChecklistAction} className="flex gap-2"><button className="btn">نصب چک‌لیست آماده</button><a href="/api/vat-checklist" className="btn-ghost" download>دانلود فایل اکسل آن</a></form>
    </div>
    <div className="card mb-6 border-r-4" style={{ borderRightColor: 'var(--brand, #1f4e79)' }}>
      <h2 className="font-semibold mb-1">چک‌لیست آماده: اظهارنامه‌ی مالیات عملکرد شرکت‌ها (دسته‌ی حسابداری)</h2>
      <p className="text-sm leading-7 mb-2">۷ بخش از بستن دفاتر و صورت‌های مالی تا تراز مالیاتی، تعدیلات، ارسال اظهارنامه، پرداخت و بایگانی. با یک کلیک ساخته می‌شود و بعد قابل ویرایش است.</p>
      <form action={installTaxChecklistAction} className="flex gap-2"><button className="btn">نصب چک‌لیست آماده</button><a href="/api/tax-checklist" className="btn-ghost" download>دانلود فایل اکسل آن</a></form>
    </div>
    <form action={importChecklistAction} className="card grid gap-3 md:grid-cols-2 mb-6">
      <label className="text-sm md:col-span-2">فایل اکسل (.xlsx، حداکثر ۵ مگابایت)<input type="file" name="file" accept=".xlsx" required className="inp mt-1" /></label>
      <label className="text-sm">نام چک‌لیست (خالی = نام فایل)<input name="name" maxLength={200} className="inp mt-1" /></label>
      <label className="text-sm">دسته‌بندی<input name="category" list="cats" maxLength={80} className="inp mt-1" placeholder="مثلاً: حسابداری، حسابرسی" /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label className="text-sm md:col-span-2">دستورالعمل کلی (اختیاری)<textarea name="instructions" rows={2} maxLength={5000} className="inp mt-1" /></label>
      <div className="md:col-span-2 flex gap-2"><button className="btn">ساخت چک‌لیست از فایل</button><a href="/checklist-sample.xlsx" className="btn-ghost" download>دانلود فایل نمونه</a></div>
    </form>
    <div className="card text-sm leading-7">
      <h2 className="font-semibold mb-1">قالب فایل</h2>
      <ul className="list-disc pr-5">
        <li><b>هر برگه (Sheet) = یک بخش</b> از چک‌لیست؛ نام برگه، عنوان بخش می‌شود. (برگه‌های پنهان خوانده نمی‌شوند.)</li>
        <li>در هر برگه، ردیف سرتیتر باید ستونی به نام <b>عنوان</b> (یا آیتم / سؤال / شرح / مورد) داشته باشد؛ هر ردیف زیر آن یک آیتم است.</li>
        <li>ستون‌های اختیاری: <b>کد، توضیح، دستورالعمل، نقش، اولویت، مرجع</b> (مأخذ قانونی)، <b>بخش</b> (برای تقسیم یک برگه به چند بخش)، و <b>ستون‌های ورودی</b> (مثلاً: «پاسخ | بله، خیر؛ مستندات» — با «؛» جدا می‌شوند و بعد از «|» گزینه‌ها می‌آیند).</li>
        <li>اگر سرتیتر نداشته باشید، ستون اول هر برگه آیتم‌ها در نظر گرفته می‌شود.</li>
        <li>حداکثر ۳٬۰۰۰ آیتم و ۱۵۰ بخش در هر فایل. ساخت یک‌جاست: اگر مشکلی باشد هیچ چیز ساخته نمی‌شود.</li>
        <li>پس از ساخت، چک‌لیست در «چک‌لیست‌های اختصاصی» دیده می‌شود و مثل سایر قالب‌ها قابل ویرایش و استفاده در پروژه‌هاست.</li>
      </ul>
    </div>
  </>);
});

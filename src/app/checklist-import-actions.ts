'use server';
import { redirect } from 'next/navigation';
import { requireCtx, withParam } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import { importChecklistFromExcel } from '@/lib/dal/checklist-import';
import { LIMITS } from '@/lib/import/custom-xlsx';
import { TAX_CHECKLIST_CATEGORY, TAX_CHECKLIST_INSTRUCTIONS, TAX_CHECKLIST_NAME, buildTaxChecklistWorkbook } from '@/lib/tax-checklist';
import { VAT_CHECKLIST_CATEGORY, VAT_CHECKLIST_INSTRUCTIONS, VAT_CHECKLIST_NAME, buildVatChecklistWorkbook } from '@/lib/vat-checklist';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export async function importChecklistAction(fd: FormData) {
  const ctx = await requireCtx(); const back = '/templates/import'; const f = fd.get('file');
  if (!(f instanceof File) || !f.size) redirect(withParam(back, 'err', 'فایل اکسل انتخاب نشده است'));
  if (!/\.xlsx$/i.test(f.name)) redirect(withParam(back, 'err', 'فقط فایل .xlsx پذیرفته می‌شود'));
  if (f.size > LIMITS.bytes) redirect(withParam(back, 'err', 'حجم فایل بیش از ۵ مگابایت است'));
  let r;
  try { r = await importChecklistFromExcel(ctx, { name: s(fd, 'name') || f.name.replace(/\.xlsx$/i, ''), category: s(fd, 'category'), instructions: s(fd, 'instructions'), bytes: Buffer.from(await f.arrayBuffer()) }); }
  catch (e) { if (e instanceof DalError) redirect(withParam(back, 'err', e.message)); throw e; }
  const w = r.warnings.length ? ` — ${r.warnings.length} هشدار: ${r.warnings.slice(0, 3).join(' | ')}` : '';
  redirect(withParam(`/templates/${r.setId}`, 'ok', `چک‌لیست ساخته شد: ${r.modules} بخش، ${r.items} آیتم${w}`));
}

/** نصب یک‌کلیکی چک‌لیست آماده‌ی ارزش افزوده‌ی فصلی در دسته‌ی «حسابداری». */
export async function installVatChecklistAction() {
  const ctx = await requireCtx(); const back = '/templates/import';
  let r;
  try { r = await importChecklistFromExcel(ctx, { name: VAT_CHECKLIST_NAME, category: VAT_CHECKLIST_CATEGORY, instructions: VAT_CHECKLIST_INSTRUCTIONS, bytes: await buildVatChecklistWorkbook() }); }
  catch (e) { if (e instanceof DalError) redirect(withParam(back, 'err', e.message)); throw e; }
  redirect(withParam(`/templates/${r.setId}`, 'ok', `چک‌لیست ارزش افزوده نصب شد: ${r.modules} بخش، ${r.items} آیتم`));
}

/** نصب یک‌کلیکی چک‌لیست آماده‌ی اظهارنامه‌ی عملکرد (مالیات بر درآمد شرکت‌ها) در دسته‌ی «حسابداری». */
export async function installTaxChecklistAction() {
  const ctx = await requireCtx(); const back = '/templates/import';
  let r;
  try { r = await importChecklistFromExcel(ctx, { name: TAX_CHECKLIST_NAME, category: TAX_CHECKLIST_CATEGORY, instructions: TAX_CHECKLIST_INSTRUCTIONS, bytes: await buildTaxChecklistWorkbook() }); }
  catch (e) { if (e instanceof DalError) redirect(withParam(back, 'err', e.message)); throw e; }
  redirect(withParam(`/templates/${r.setId}`, 'ok', `چک‌لیست اظهارنامه‌ی عملکرد نصب شد: ${r.modules} بخش، ${r.items} آیتم`));
}

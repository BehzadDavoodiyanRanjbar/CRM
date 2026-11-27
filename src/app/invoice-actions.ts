'use server';
import { redirect } from 'next/navigation';
import { act, requireCtx, withParam } from '@/lib/session';
import { DalError, invalid } from '@/lib/dal/core';
import * as inv from '@/lib/dal/invoices';

type FD = FormData;
const s = (fd: FD, k: string) => String(fd.get(k) ?? '').trim();
const back = (fd: FD) => { const b = s(fd, 'back'); return b.startsWith('/') && !b.startsWith('//') ? b : '/invoices'; };

export async function saveTaxSettingsAction(fd: FD) {
  await act(back(fd), async (c) => await inv.saveTaxSettings(c, { economicCode: s(fd, 'economicCode'), taxMemoryId: s(fd, 'taxMemoryId'), branchCode: s(fd, 'branchCode'), env: s(fd, 'env') || 'sandbox', defaultVat: s(fd, 'defaultVat'), timeoutSec: s(fd, 'timeoutSec') || '60', connectRetries: s(fd, 'connectRetries') || '3', defaultSstid: s(fd, 'defaultSstid'), seller: Object.fromEntries(['name', 'regNo', 'nationalId', 'postalCode', 'phone', 'city', 'province', 'address'].map((k) => [k, s(fd, 'seller_' + k)])) }), 'تنظیمات ذخیره شد');
}
export async function saveProductAction(fd: FD) {
  await act(back(fd), async (c) => await inv.saveProduct(c, { id: s(fd, 'id') || null, sstid: s(fd, 'sstid'), title: s(fd, 'title'), mu: s(fd, 'mu'), vatRate: s(fd, 'vatRate') }), 'ذخیره شد');
}
export async function deleteProductAction(fd: FD) { await act(back(fd), async (c) => await inv.deleteProduct(c, s(fd, 'id')), 'حذف شد'); }

export async function saveInvoiceAction(fd: FD) {
  const ctx = await requireCtx(); const id = s(fd, 'id'); let payload: inv.InvoiceForm;
  try { payload = JSON.parse(s(fd, 'payload')) as inv.InvoiceForm; if (!payload || typeof payload !== 'object') throw invalid('داده‌ی فاکتور نامعتبر است'); }
  catch (e) { redirect(withParam(back(fd), 'err', e instanceof DalError ? e.message : 'داده‌ی فاکتور نامعتبر است')); }
  let result: { id: string; status: string };
  try { result = id ? await inv.updateInvoice(ctx, id, payload) : await inv.createInvoice(ctx, payload); }
  catch (e) { if (e instanceof DalError) redirect(withParam(back(fd), 'err', e.message)); throw e; }
  redirect(withParam(`/invoices/${result.id}`, 'ok', result.status === 'READY' ? 'فاکتور ذخیره شد و آماده ارسال است' : 'فاکتور به‌صورت پیش‌نویس ذخیره شد؛ خطاهای آن را برطرف کنید'));
}
export async function deleteInvoiceAction(fd: FD) { await act('/invoices', async (c) => await inv.deleteInvoice(c, s(fd, 'id')), 'فاکتور حذف شد'); }

/** «ابطال» از فهرست: فاکتور ابطالی ساخته می‌شود و کاربر برای ارسال به صفحه‌ی آن می‌رود. */
export async function cancelInvoiceAction(fd: FD) {
  const id = s(fd, 'id'); const r = await act('/invoices', async (c) => await inv.createCancelInvoice(c, id));
  redirect(withParam(`/invoices/${r.id}`, r.status === 'READY' ? 'ok' : 'err', r.status === 'READY' ? 'فاکتور ابطالی ساخته شد؛ برای ثبت نهایی در سامانه مؤدیان آن را ارسال کنید' : 'فاکتور ابطالی ساخته شد ولی خطا دارد؛ موارد را بررسی کنید'));
}
export async function createScenarioAction(fd: FD) {
  const r = await act('/admin/tax/scenarios', async (c) => await inv.createScenarioDraft(c, s(fd, 'scenario'), { customerId: s(fd, 'customerId') || null, refId: s(fd, 'refId') || null }));
  redirect(withParam(`/invoices/${r.id}`, 'ok', 'پیش‌نویس سناریو ' + s(fd, 'scenario') + ' ساخته شد؛ آن را بررسی و در صورت تمایل به sandbox ارسال کنید'));
}
export async function saveUnitAction(fd: FD) { await act('/admin/tax/units', async (c) => await inv.saveUnit(c, { code: s(fd, 'code'), title: s(fd, 'title') }), 'ذخیره شد'); }
export async function deleteUnitAction(fd: FD) { await act('/admin/tax/units', async (c) => await inv.deleteUnit(c, s(fd, 'id')), 'حذف شد'); }
export async function importUnitsAction(fd: FD) {
  let text = String(fd.get('text') ?? '');
  const f = fd.get('file');
  if (f instanceof File && f.size > 0) {
    if (f.size > 2_000_000) throw new DalError('INVALID', 'فایل بزرگ‌تر از ۲ مگابایت است');
    if (/\.xlsx$/i.test(f.name)) {
      const ExcelJS = (await import('exceljs')).default; const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer() as ArrayBuffer);
      const ws = wb.worksheets[0]; const lines: string[] = [];
      ws?.eachRow((row) => { const v = (i: number) => { const c = row.getCell(i).value; return c === null || c === undefined ? '' : typeof c === 'object' ? String((c as { text?: string; result?: unknown }).text ?? (c as { result?: unknown }).result ?? '') : String(c); }; lines.push(v(1) + '\t' + v(2)); });
      text += '\n' + lines.join('\n');
    } else text += '\n' + await f.text();
  }
  const r = await act('/admin/tax/units', async (c) => await inv.importUnits(c, text));
  redirect(withParam('/admin/tax/units', 'ok', `${r.added} واحد جدید، ${r.updated} به‌روزرسانی` + (r.skipped.length ? ` — ${r.skipped.length} سطر نامعتبر نادیده گرفته شد` : '')));
}

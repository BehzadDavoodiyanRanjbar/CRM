'use server';
import { redirect } from 'next/navigation';
import { act } from '@/lib/session';
import { addManualAdjustment, createTaxBalance, deleteTaxBalance, removeManualAdjustment, saveAutoAdjustments, saveClassification, updateTaxParams } from '@/lib/dal/tax-balance';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const base = (pid: string) => `/projects/${encodeURIComponent(pid)}/tax-balance`;

export async function createTaxAction(fd: FormData) {
  const pid = s(fd, 'projectId'); const here = base(pid);
  const r = await act(here, async (c) => await createTaxBalance(c, pid, { statementId: s(fd, 'statementId'), title: s(fd, 'title'), year: s(fd, 'year'), ratePct: s(fd, 'ratePct'), lossCarried: s(fd, 'lossCarried'), withheld: s(fd, 'withheld'), taxDepreciation: s(fd, 'taxDepreciation') }));
  redirect(`${here}/${r.id}`);
}
export async function updateTaxParamsAction(fd: FormData) {
  const pid = s(fd, 'projectId'), id = s(fd, 'id');
  await act(`${base(pid)}/${id}`, async (c) => await updateTaxParams(c, pid, id, { title: s(fd, 'title'), ratePct: s(fd, 'ratePct'), lossCarried: s(fd, 'lossCarried'), withheld: s(fd, 'withheld'), taxDepreciation: s(fd, 'taxDepreciation') }), 'تنظیمات ذخیره شد');
}
export async function saveAdjustmentsAction(fd: FormData) {
  const pid = s(fd, 'projectId'), id = s(fd, 'id');
  const keys = fd.getAll('key').map(String);
  const items = keys.map((key) => ({ key, on: fd.getAll('on').map(String).includes(key), pct: s(fd, `pct_${key}`) }));
  await act(`${base(pid)}/${id}`, async (c) => await saveAutoAdjustments(c, pid, id, items), 'تعدیلات ذخیره شد');
}
export async function addManualAction(fd: FormData) {
  const pid = s(fd, 'projectId'), id = s(fd, 'id');
  await act(`${base(pid)}/${id}`, async (c) => await addManualAdjustment(c, pid, id, { label: s(fd, 'label'), dir: s(fd, 'dir'), amount: s(fd, 'amount'), note: s(fd, 'note') }), 'تعدیل دستی افزوده شد');
}
export async function removeManualAction(fd: FormData) {
  const pid = s(fd, 'projectId'), id = s(fd, 'id');
  await act(`${base(pid)}/${id}`, async (c) => await removeManualAdjustment(c, pid, id, s(fd, 'manualId')), 'تعدیل حذف شد');
}
export async function saveClassificationAction(fd: FormData) {
  const pid = s(fd, 'projectId'), id = s(fd, 'id'); const types: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith('t_')) types[k.slice(2)] = String(v);
  await act(`${base(pid)}/${id}`, async (c) => await saveClassification(c, pid, id, types), 'طبقه‌بندی حساب‌ها ذخیره شد');
}
export async function deleteTaxAction(fd: FormData) {
  const pid = s(fd, 'projectId');
  await act(base(pid), async (c) => await deleteTaxBalance(c, pid, s(fd, 'id')), 'تراز مالیاتی حذف شد');
}

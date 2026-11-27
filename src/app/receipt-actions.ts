'use server';
import { redirect } from 'next/navigation';
import { act, requireCtx, withParam } from '@/lib/session';
import { DalError } from '@/lib/dal/core';
import * as rc from '@/lib/dal/receipts';

type FD = FormData;
const s = (fd: FD, k: string) => String(fd.get(k) ?? '').trim();
const back = (fd: FD) => { const b = s(fd, 'back'); return b.startsWith('/') && !b.startsWith('//') ? b : '/receipts'; };
const allocsOf = (fd: FD) => [...fd.entries()].filter(([k]) => k.startsWith('alloc_')).map(([k, v]) => ({ invoiceId: k.slice(6), amount: String(v) })).filter((a) => a.amount.trim() !== '');

export async function createReceiptAction(fd: FD) {
  const ctx = await requireCtx(); let id: string;
  try { id = await rc.createReceipt(ctx, { customerId: s(fd, 'customerId'), dateJalali: s(fd, 'dateJalali'), amount: s(fd, 'amount'), method: s(fd, 'method') || 'TRANSFER', refNo: s(fd, 'refNo'), notes: s(fd, 'notes'), autoAllocate: s(fd, 'auto') === '1' }); }
  catch (e) { if (e instanceof DalError) redirect(withParam(back(fd), 'err', e.message)); throw e; }
  redirect(withParam(`/receipts/${id}`, 'ok', 'دریافت ثبت شد'));
}
export async function setAllocationsAction(fd: FD) {
  const id = s(fd, 'id'); await act(`/receipts/${id}`, async (c) => await rc.setAllocations(c, id, allocsOf(fd), s(fd, 'auto') === '1'), 'تخصیص ذخیره شد');
}
export async function deleteReceiptAction(fd: FD) { await act('/receipts', async (c) => await rc.deleteReceipt(c, s(fd, 'id')), 'دریافت حذف شد'); }

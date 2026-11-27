'use server';
import { redirect } from 'next/navigation';
import { act, withParam } from '@/lib/session';
import * as md from '@/lib/dal/moodian';

type FD = FormData;
const envP = (fd: FormData) => (String(fd.get('keyEnv') ?? '') === 'prod' ? 'prod' : String(fd.get('keyEnv') ?? '') === 'sandbox' ? 'sandbox' : undefined) as 'prod' | 'sandbox' | undefined;
const s = (fd: FD, k: string) => String(fd.get(k) ?? '').trim();
const back = (fd: FD, d: string) => { const b = s(fd, 'back'); return b.startsWith('/') && !b.startsWith('//') ? b : d; };

export async function generateKeyAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.generateClientKey(c, envP(fd)); }, 'جفت‌کلید ساخته شد؛ کلید عمومی را در کارپوشه بارگذاری کنید'); }
export async function saveKeyAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.saveClientKey(c, s(fd, 'privateKey'), s(fd, 'keyId'), envP(fd)); }, 'کلید ذخیره شد'); }
export async function removeKeyAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.removeClientKey(c, envP(fd)); }, 'کلید حذف شد'); }
export async function saveApiUrlAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.saveApiUrl(c, s(fd, 'apiUrl'), envP(fd)); }, 'آدرس ذخیره شد'); }
export async function testConnectionAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.testConnection(c, envP(fd)); }, 'اتصال برقرار شد و توکن دریافت شد'); }
export async function saveKeyIdAction(fd: FD) { await act(back(fd, '/admin/tax'), async (c) => { await md.saveKeyId(c, s(fd, 'keyId'), envP(fd)); }, 'شناسه کلید ذخیره شد'); }
export async function networkTestAction(fd: FD) {
  const r = await act(back(fd, '/admin/tax'), async (c) => await md.networkTest(c, envP(fd)));
  redirect(withParam(back(fd, '/admin/tax'), r.some((x) => x.ok) ? 'ok' : 'err', 'تست شبکه: ' + r.map((x) => `${x.url.replace('https://', '')} → ${x.status ?? 'بدون پاسخ'} (${x.ms}ms) ${x.note}`).join(' | ')));
}
export async function probeAction(fd: FD) {
  const r = await act(back(fd, '/admin/tax'), async (c) => await md.probe(c, envP(fd)));
  redirect(withParam(back(fd, '/admin/tax'), r.ok ? 'ok' : 'err', 'تشخیص کامل: ' + r.steps.map((x) => `${x.step} ${x.ok ? '✓' : '✗ ' + x.note} (${x.ms}ms)`).join(' ، ')));
}
export async function sendInvoiceAction(fd: FD) {
  const id = s(fd, 'id'); const r = await act(`/invoices/${id}`, async (c) => await md.sendInvoice(c, id, { confirmProd: s(fd, 'confirmProd') === '1' }));
  redirect(withParam(`/invoices/${id}`, r.status === 'SENT' ? 'ok' : 'err', r.message));
}
export async function inquireInvoiceAction(fd: FD) {
  const id = s(fd, 'id'); const r = await act(`/invoices/${id}`, async (c) => await md.inquireInvoice(c, id));
  redirect(withParam(`/invoices/${id}`, r.status === 'REJECTED' ? 'err' : 'ok', r.message + (r.error ? ' — ' + r.error : '')));
}
export async function inquirePendingAction(fd: FD) { await act(back(fd, '/invoices'), async (c) => { await md.inquirePending(c); }, 'استعلام فاکتورهای ارسال‌شده انجام شد'); }

export async function sendReadyAction(fd: FD) {
  const r = await act(back(fd, '/invoices'), async (c) => await md.sendReady(c, { confirmProd: s(fd, 'confirmProd') === '1' }));
  if (!r.total) redirect(withParam(back(fd, '/invoices'), 'ok', 'فاکتور آماده‌ی ارسالی وجود ندارد'));
  const msg = `${r.sent} از ${r.total} فاکتور ارسال شد` + (r.failed.length ? ` — ناموفق: ${r.failed.slice(0, 3).join(' | ')}` : '');
  redirect(withParam(back(fd, '/invoices'), r.failed.length ? 'err' : 'ok', msg));
}

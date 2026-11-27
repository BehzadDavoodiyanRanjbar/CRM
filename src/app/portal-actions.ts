'use server';
import { redirect } from 'next/navigation';
import * as sup from '@/lib/dal/support';
import * as portal from '@/lib/dal/portal';
import * as nt from '@/lib/dal/notifications';
import * as fst from '@/lib/dal/fin-statements';
import { withParam } from '@/lib/session';
import { sendTestMail, setSmtp } from '@/lib/mail';
import { DalError, invalid } from '@/lib/dal/core';
import { act } from '@/lib/session';
import { toEnDigits } from '@/lib/text';

type FD = FormData;
const s = (fd: FD, k: string) => String(fd.get(k) ?? '').trim();
const sn = (fd: FD, k: string) => s(fd, k) || null;
const back = (fd: FD) => { const b = s(fd, 'back'); return b.startsWith('/') && !b.startsWith('//') ? b : '/'; };
const fileOf = async (fd: FD) => {
  const f = fd.get('file');
  if (!(f instanceof File) || f.size === 0) throw invalid('فایلی انتخاب نشده است');
  return { name: f.name, bytes: Buffer.from(await f.arrayBuffer()), mime: f.type || null };
};

// ---------- customer (portal) ----------
export async function clientCreateTicketAction(fd: FD) {
  let id = '';
  await act('/portal/tickets', async (c) => {
    id = (await sup.clientCreateTicket(c, { subject: s(fd, 'subject'), body: s(fd, 'body'), projectId: sn(fd, 'projectId') })).id;
    const f = fd.get('file');
    if (f instanceof File && f.size > 0) await sup.clientAddTicketFile(c, id, await fileOf(fd));
  });
  redirect(`/portal/tickets/${id}?ok=${encodeURIComponent('تیکت ثبت شد')}`);
}
export async function clientReplyAction(fd: FD) {
  const id = s(fd, 'id');
  await act(`/portal/tickets/${id}`, async (c) => {
    const body = s(fd, 'body'); const f = fd.get('file'); const hasFile = f instanceof File && f.size > 0;
    if (body) await sup.clientReply(c, id, body); else if (!hasFile) throw invalid('متن پیام یا فایل لازم است');
    if (hasFile) await sup.clientAddTicketFile(c, id, await fileOf(fd));
  }, 'ارسال شد');
}
export async function clientUploadRequestAction(fd: FD) {
  await act(back(fd), async (c) => { await sup.clientUploadForRequest(c, s(fd, 'id'), await fileOf(fd)); }, 'فایل ارسال شد');
}

// ---------- staff ----------
export async function staffReplyAction(fd: FD) {
  const id = s(fd, 'id');
  await act(`/tickets/${id}`, async (c) => {
    const body = s(fd, 'body'); const f = fd.get('file'); const hasFile = f instanceof File && f.size > 0;
    if (body) await sup.staffReply(c, id, body, s(fd, 'internal') === '1'); else if (!hasFile) throw invalid('متن پیام یا فایل لازم است');
    if (hasFile) await sup.staffAddTicketFile(c, id, await fileOf(fd));
  }, 'ثبت شد');
}
export async function setTicketStatusAction(fd: FD) { const id = s(fd, 'id'); await act(`/tickets/${id}`, async (c) => await sup.setTicketStatus(c, id, s(fd, 'status')), 'وضعیت تغییر کرد'); }
export async function createRequestAction(fd: FD) {
  await act(back(fd), async (c) => await sup.createRequest(c, s(fd, 'customerId'), { title: s(fd, 'title'), description: sn(fd, 'description'), dueDate: sn(fd, 'dueDate') ? toEnDigits(s(fd, 'dueDate')) : null, projectId: sn(fd, 'projectId') }), 'درخواست ثبت شد');
}
export async function setRequestStatusAction(fd: FD) { await act(back(fd), async (c) => await sup.setRequestStatus(c, s(fd, 'id'), s(fd, 'status') === 'CLOSED' ? 'CLOSED' : 'OPEN'), 'ذخیره شد'); }
export async function createClientUserAction(fd: FD) {
  await act(back(fd), async (c) => await portal.createClientUser(c, s(fd, 'customerId'), { username: s(fd, 'username'), password: s(fd, 'password'), fullName: s(fd, 'fullName'), email: sn(fd, 'email') }), 'کاربر مشتری ساخته شد');
}
export async function setClientActiveAction(fd: FD) { await act(back(fd), async (c) => await portal.setClientActive(c, s(fd, 'id'), s(fd, 'active') === '1'), 'ذخیره شد'); }
export async function resetClientPasswordAction(fd: FD) { await act(back(fd), async (c) => await portal.resetClientPassword(c, s(fd, 'id'), String(fd.get('password') ?? '')), 'گذرواژه‌ی جدید ثبت شد'); }
export async function setClientVisibleAction(fd: FD) {
  await act(back(fd), async (c) => await portal.setClientVisible(c, s(fd, 'projectId'), fd.getAll('itemId').map(String), s(fd, 'value') === '1'), 'ذخیره شد');
}
export async function markNotificationsReadAction(fd: FD) { await act(back(fd), async (c) => await nt.markRead(c, sn(fd, 'id'))); redirect(back(fd)); }

export async function saveSmtpAction(fd: FD) {
  await act('/admin/email', async (c) => await setSmtp(c, { host: s(fd, 'host'), port: Number(toEnDigits(s(fd, 'port'))), secure: s(fd, 'secure') === '1', user: s(fd, 'user'), password: String(fd.get('password') ?? ''), from: s(fd, 'from') }), 'تنظیمات ایمیل ذخیره شد');
}
export async function testMailAction(fd: FD) {
  try { await act('/admin/email', async (c) => { await sendTestMail(c, s(fd, 'to')); }); } catch (e) { if (e instanceof DalError) redirect('/admin/email?err=' + encodeURIComponent(e.message)); throw e; }
  redirect('/admin/email?ok=' + encodeURIComponent('ایمیل آزمایشی ارسال شد'));
}

export async function clientUploadStatementAction(fd: FD) {
  const f = fd.get('file'); const file = f instanceof File ? { name: f.name, bytes: Buffer.from(await f.arrayBuffer()) } : { name: '', bytes: Buffer.alloc(0) };
  const r = await act(back(fd), async (c) => await fst.clientUploadStatement(c, s(fd, 'projectId'), { kind: s(fd, 'kind'), periodEnd: s(fd, 'periodEnd'), periodLabel: s(fd, 'periodLabel'), software: s(fd, 'software'), note: s(fd, 'note') }, file));
  redirect(withParam(back(fd), 'ok', `فایل با موفقیت ارسال شد (${r.rows.toLocaleString('fa-IR')} ردیف خوانده شد)`));
}

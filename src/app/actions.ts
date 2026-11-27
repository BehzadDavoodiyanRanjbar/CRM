'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { platformSmtp, sendPlatformMail } from '@/lib/mail';
import { BRAND } from '@/lib/brand';
import { getDb } from '@/db';
import { listTeams, loginCheck, requestTrialSignup, completeTrialSignup, issueSignupSms, verifySignupSms, SIGNUP_LINK_HOURS, setTrial, authenticate, createTeam, createTenant, createUser, removeMember, renameTeam, setMember, setPassword, setTeamActive, setTenantActive, updateUser } from '@/lib/dal/admin';
import { setWeights } from '@/lib/dal/weights';
import * as crm from '@/lib/dal/crm';
import * as adm from '@/lib/dal/admin';
import * as cl from '@/lib/dal/checklists';
import * as fin from '@/lib/dal/finance';
import * as ctr from '@/lib/dal/contracts';
import * as fs from '@/lib/dal/fin-statements';
import * as ex from '@/lib/dal/execution';
import * as pr from '@/lib/dal/project-report';
import * as tf from '@/lib/dal/twofa';
import * as tm from '@/lib/dal/time';
import * as rf from '@/lib/dal/rollforward';
import * as rm from '@/lib/dal/reminders';
import * as sg from '@/lib/dal/signature';
import * as qc from '@/lib/dal/quality';
import * as as_ from '@/lib/dal/assistant';
import { buildReportDocx } from '@/lib/report/docx';
import bcrypt from 'bcryptjs';
import { DalError, invalid, need } from '@/lib/dal/core';
import { createSession, destroySession, act, getCtx, withParam } from '@/lib/session';
import { suggestByRole } from '@/lib/engine/assign';
import { parseAmount } from '@/lib/engine/validation';
import { toEnDigits, toFaDigits } from '@/lib/text';
import { clearLoginFails, loginBlockedMs, rateHit, recordLoginFail } from '@/lib/ratelimit';
import { verifyCaptcha } from '@/lib/captcha';
import { smsConfigured, sendSmsCode } from '@/lib/sms';

type FD = FormData;
const s = (fd: FD, k: string) => String(fd.get(k) ?? '').trim();
const sn = (fd: FD, k: string) => s(fd, k) || null;
const num = (fd: FD, k: string, label: string): number | null => {
  const v = toEnDigits(s(fd, k)); if (v === '') return null;
  const n = Number(v); if (!Number.isFinite(n)) throw invalid(`${label} باید عدد باشد`); return n;
};
/** only same-site relative paths are allowed as a return address (no open redirect) */
const back = (fd: FD) => { const b = s(fd, 'back'); return b.startsWith('/') && !b.startsWith('//') ? b : '/'; };

const clientIp = async () => { const { headers } = await import('next/headers'); const h = await headers(); return (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? 'local').split(',')[0].trim(); };

export async function loginAction(fd: FD) {
  const ip = await clientIp();
  const rk = `${s(fd, 'username').toLowerCase()}|${ip}`;
  const bad = (m: string) => redirect('/login?err=' + encodeURIComponent(m));
  const wait = loginBlockedMs(rk);
  if (wait > 0) bad(`تعداد تلاش ناموفق زیاد بود؛ ${Math.ceil(wait / 60000)} دقیقه‌ی دیگر دوباره تلاش کنید`);
  if (!(await verifyCaptcha(s(fd, 'captcha')))) bad('کد امنیتی درست نیست. تصویر جدید را ببینید و دوباره تلاش کنید');
  const r = await loginCheck(getDb(), s(fd, 'username'), s(fd, 'password'), Date.now(), s(fd, 'totp'));
  if ('error' in r) {
    if (r.error === 'TRIAL_ENDED') bad('دوره‌ی آزمایشی ۱۵ روزه‌ی این موسسه به پایان رسیده است. برای فعال‌سازی حساب با پشتیبانی تماس بگیرید');
    if (r.error === 'TOTP_REQUIRED') bad('این حساب ورود دومرحله‌ای دارد. کد ۶ رقمی برنامه‌ی احراز هویت را در کادر «کد ورود دومرحله‌ای» وارد کنید');
    if (r.error === 'TOTP_BAD') { recordLoginFail(rk); bad('کد ورود دومرحله‌ای درست نیست'); }
    recordLoginFail(rk); bad('نام کاربری یا گذرواژه درست نیست');
  } else {
    clearLoginFails(rk);
    await createSession(r.user.id);
    redirect('/');
  }
}

export async function signupAction(fd: FD) {
  const ip = await clientIp();
  const bad = (m: string) => redirect('/signup?err=' + encodeURIComponent(m));
  if (!(await verifyCaptcha(s(fd, 'captcha')))) bad('کد امنیتی درست نیست. تصویر جدید را ببینید و دوباره تلاش کنید');
  if (!rateHit(`signup|${ip}`, 5, 60 * 60 * 1000)) bad('تعداد درخواست ثبت‌نام از این شبکه بیش از حد مجاز است. یک ساعت بعد دوباره تلاش کنید');
  if (s(fd, 'password') !== s(fd, 'password2')) bad('گذرواژه و تکرار آن یکی نیست');
  if (!platformSmtp()) bad('سرویس ایمیل سامانه هنوز تنظیم نشده است. با پشتیبانی تماس بگیرید');
  let email = '';
  try {
    const r = await requestTrialSignup(getDb(), { firmName: s(fd, 'firmName'), fullName: s(fd, 'fullName'), username: s(fd, 'username'), password: s(fd, 'password'), phone: s(fd, 'phone'), email: s(fd, 'email') });
    email = r.email;
    if (!rateHit(`signup-mail|${email}`, 3, 60 * 60 * 1000)) bad('برای این ایمیل بیش از حد درخواست داده شده است. بعداً تلاش کنید');
    const base = (process.env.APP_BASE_URL ?? '').replace(/\/$/, '') || `${(await headers()).get('x-forwarded-proto') ?? 'https'}://${(await headers()).get('x-forwarded-host') ?? (await headers()).get('host')}`;
    await sendPlatformMail(email, `تأیید ایمیل و تکمیل ثبت‌نام — ${BRAND.company}`,
      `سلام ${s(fd, 'fullName')}،\n\nبرای تکمیل ثبت‌نام رایگان ۱۵ روزه در سامانه‌ی ${BRAND.company}، روی لینک زیر بزنید (تا ${SIGNUP_LINK_HOURS} ساعت معتبر است):\n\n${base}/signup/verify?t=${r.token}\n\nاگر شما ثبت‌نام نکرده‌اید، این ایمیل را نادیده بگیرید.\n\n${BRAND.company}\n${BRAND.contact.website}`);
  } catch (e) {
    if (e instanceof DalError) bad(e.message);
    throw e;
  }
  redirect('/signup/sent?e=' + encodeURIComponent(email));
}
/** ارسال کد پیامکی تأیید موبایل (بعد از کلیک روی لینک ایمیل). */
export async function sendSignupSmsAction(fd: FD) {
  const t = s(fd, 't'); const back = (k: 'err' | 'ok', m: string) => redirect(`/signup/verify?t=${encodeURIComponent(t)}&${k}=${encodeURIComponent(m)}`);
  if (!smsConfigured()) back('err', 'سرویس پیامک فعال نیست');
  const ip = await clientIp();
  if (!rateHit(`signup-sms-ip|${ip}`, 10, 60 * 60 * 1000)) back('err', 'تعداد درخواست کد پیامکی از این شبکه بیش از حد مجاز است. بعداً تلاش کنید');
  try {
    const r = await issueSignupSms(getDb(), t);
    if (!rateHit(`signup-sms-phone|${r.phone}`, 5, 60 * 60 * 1000)) back('err', 'برای این شماره بیش از حد کد درخواست شده است. بعداً تلاش کنید');
    await sendSmsCode(r.phone, r.code, BRAND.company);
  } catch (e) {
    if (e instanceof DalError) back('err', e.message);
    throw e;
  }
  back('ok', 'کد تأیید به موبایل شما پیامک شد');
}
export async function verifySignupAction(fd: FD) {
  const t = s(fd, 't');
  try {
    if (smsConfigured()) await verifySignupSms(getDb(), t, s(fd, 'code'));
    const r = await completeTrialSignup(getDb(), t, Date.now(), { requirePhone: smsConfigured() });
    await createSession(r.userId);
  } catch (e) {
    if (e instanceof DalError) redirect(e.code === 'NOT_FOUND' ? '/signup?err=' + encodeURIComponent(e.message) : `/signup/verify?t=${encodeURIComponent(t)}&err=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect('/projects?ok=' + encodeURIComponent('ایمیل و موبایل تأیید و ثبت‌نام کامل شد؛ ۱۵ روز آزمایشی رایگان شما شروع شد'));
}
export async function logoutAction() { await destroySession(); redirect('/login'); }

// ---------- platform ----------
export async function createTenantAction(fd: FD) {
  await act('/platform', async (c) => await createTenant(c, { name: s(fd, 'name'), slug: s(fd, 'slug'), managerUsername: s(fd, 'username'), managerPassword: s(fd, 'password'), managerFullName: s(fd, 'fullName') }), 'موسسه ساخته شد');
}
export async function setTrialAction(fd: FD) {
  const d = s(fd, 'days');
  await act('/platform', async (c) => await setTrial(c, s(fd, 'id'), d === '' ? null : Number(d)), 'ذخیره شد');
}
export async function setTenantActiveAction(fd: FD) { await act('/platform', async (c) => await setTenantActive(c, s(fd, 'id'), s(fd, 'active') === '1'), 'ذخیره شد'); }

// ---------- firm admin ----------
export async function createUserAction(fd: FD) {
  await act('/admin/users', async (c) => await createUser(c, { username: s(fd, 'username'), password: s(fd, 'password'), fullName: s(fd, 'fullName'), role: s(fd, 'role'), jobRole: sn(fd, 'jobRole'), email: sn(fd, 'email') }), 'کاربر ساخته شد');
}
export async function updateUserAction(fd: FD) {
  await act('/admin/users', async (c) => await updateUser(c, s(fd, 'id'), { fullName: s(fd, 'fullName'), role: s(fd, 'role'), jobRole: sn(fd, 'jobRole'), email: s(fd, 'email'), active: s(fd, 'active') === '1', mobile: s(fd, 'mobile'), hourlyRate: s(fd, 'hourlyRate'), weeklyHours: s(fd, 'weeklyHours') }), 'ذخیره شد');
}
export async function setUserAccessAction(fd: FD) {
  const id = s(fd, 'id'); const modes: Record<string, string> = {}; for (const [k, v] of fd.entries()) if (k.startsWith('m_')) modes[k.slice(2)] = String(v);
  const r = await act(`/admin/users/${id}/access`, async (c) => await adm.setUserAccess(c, id, modes));
  redirect(withParam(`/admin/users/${id}/access`, 'ok', r.grant || r.deny ? `ذخیره شد (${r.grant} مجوز اضافه، ${r.deny} ممنوعیت)` : 'ذخیره شد؛ همه‌ی دسترسی‌ها طبق نقش است'));
}
export async function setPasswordAction(fd: FD) { await act('/admin/users', async (c) => await setPassword(c, s(fd, 'id'), s(fd, 'password')), 'گذرواژه تغییر کرد'); }
export async function createTeamAction(fd: FD) { await act('/admin/teams', async (c) => await createTeam(c, s(fd, 'name')), 'تیم ساخته شد'); }
export async function renameTeamAction(fd: FD) { await act('/admin/teams', async (c) => await renameTeam(c, s(fd, 'id'), s(fd, 'name')), 'ذخیره شد'); }
export async function setTeamActiveAction(fd: FD) { await act('/admin/teams', async (c) => await setTeamActive(c, s(fd, 'id'), s(fd, 'active') === '1'), 'ذخیره شد'); }
export async function setMemberAction(fd: FD) { await act('/admin/teams', async (c) => await setMember(c, s(fd, 'teamId'), s(fd, 'userId'), s(fd, 'supervisor') === '1'), 'عضو اضافه شد'); }
export async function removeMemberAction(fd: FD) { await act('/admin/teams', async (c) => await removeMember(c, s(fd, 'teamId'), s(fd, 'userId')), 'عضو حذف شد'); }
export async function saveWeightsAction(fd: FD) {
  await act('/admin/weights', async (c) => {
    const w: Record<string, number> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith('w:')) { const n = Number(toEnDigits(String(v))); if (!Number.isFinite(n)) throw invalid('وزن باید عدد باشد'); w[k.slice(2)] = n / 100; }
    await setWeights(c, w);
  }, 'وزن‌ها ذخیره شد');
}

// ---------- CRM ----------
const custInput = (fd: FD) => ({ name: s(fd, 'name'), nationalId: sn(fd, 'nationalId'), economicCode: sn(fd, 'economicCode'), phone: sn(fd, 'phone'), address: sn(fd, 'address'), personType: sn(fd, 'personType'), postalCode: sn(fd, 'postalCode'), branchCode: sn(fd, 'branchCode'), passportNo: sn(fd, 'passportNo'), city: sn(fd, 'city'), province: sn(fd, 'province'), regNo: sn(fd, 'regNo') });
export async function createCustomerAction(fd: FD) {
  let id = '';
  await act('/customers', async (c) => { id = (await crm.createCustomer(c, custInput(fd))).id; });
  redirect(`/customers/${id}`);
}
export async function updateCustomerAction(fd: FD) { const b = back(fd); await act(b, async (c) => await crm.updateCustomer(c, s(fd, 'id'), custInput(fd)), 'ذخیره شد'); }
export async function deleteCustomerAction(fd: FD) { await act(back(fd), async (c) => await crm.deleteCustomer(c, s(fd, 'id'))); redirect('/customers'); }
export async function addContactAction(fd: FD) { await act(back(fd), async (c) => await crm.addContact(c, s(fd, 'customerId'), { name: s(fd, 'name'), position: sn(fd, 'position'), phone: sn(fd, 'phone'), email: sn(fd, 'email') }), 'ثبت شد'); }
export async function removeContactAction(fd: FD) { await act(back(fd), async (c) => await crm.removeContact(c, s(fd, 'id')), 'حذف شد'); }
export async function addNoteAction(fd: FD) { await act(back(fd), async (c) => await crm.addNote(c, s(fd, 'customerId'), s(fd, 'text')), 'یادداشت ثبت شد'); }
export async function createDossierAction(fd: FD) { await act(back(fd), async (c) => await crm.createDossier(c, s(fd, 'customerId'), { type: s(fd, 'type'), title: s(fd, 'title') }), 'پرونده ساخته شد'); }
export async function deleteDossierAction(fd: FD) { await act(back(fd), async (c) => await crm.deleteDossier(c, s(fd, 'id')), 'حذف شد'); }
export async function createProjectAction(fd: FD) {
  let id = '';
  await act(back(fd), async (c) => { id = (await crm.createProject(c, s(fd, 'dossierId'), { year: num(fd, 'year', 'سال') ?? 0, title: s(fd, 'title') || undefined, startDate: s(fd, 'startDate'), teamId: sn(fd, 'teamId') })).id; });
  redirect(`/projects/${id}`);
}
export async function updateProjectAction(fd: FD) {
  await act(back(fd), async (c) => await crm.updateProject(c, s(fd, 'id'), { title: s(fd, 'title') || undefined, startDate: s(fd, 'startDate') || undefined, teamId: sn(fd, 'teamId') }), 'ذخیره شد');
}
export async function deleteProjectAction(fd: FD) { await act(back(fd), async (c) => await crm.deleteProject(c, s(fd, 'id'))); redirect('/projects'); }

// ---------- builder ----------
const bk = (fd: FD) => back(fd);
export async function createChecklistAction(fd: FD) {
  const mode = s(fd, 'mode');
  await act(bk(fd), async (c) => {
    const pid = s(fd, 'projectId');
    if (mode === 'clone') return await cl.createChecklist(c, pid, { mode: 'clone' });
    if (mode === 'scratch') return await cl.createChecklist(c, pid, { mode: 'scratch' });
    const picks = fd.getAll('mod').map(String).map((v) => { const [setKey, moduleCode] = v.split('|'); return { setKey, moduleCode }; });
    return await cl.createChecklist(c, pid, { mode: 'templates', picks });
  }, 'چک‌لیست ساخته شد');
}
export async function addFromTemplatesAction(fd: FD) {
  await act(bk(fd), async (c) => await cl.addFromTemplates(c, s(fd, 'projectId'), fd.getAll('mod').map(String).map((v) => { const [setKey, moduleCode] = v.split('|'); return { setKey, moduleCode }; })), 'ماژول‌ها اضافه شد');
}
export async function addSectionAction(fd: FD) { await act(bk(fd), async (c) => await cl.addSection(c, s(fd, 'projectId'), s(fd, 'title')), 'بخش اضافه شد'); }
export async function renameSectionAction(fd: FD) { await act(bk(fd), async (c) => await cl.renameSection(c, s(fd, 'projectId'), s(fd, 'id'), s(fd, 'title')), 'ذخیره شد'); }
export async function deleteSectionAction(fd: FD) { await act(bk(fd), async (c) => await cl.deleteSection(c, s(fd, 'projectId'), s(fd, 'id')), 'بخش حذف شد'); }
function planning(fd: FD) {
  const p: Record<string, unknown> = { title: s(fd, 'title'), role: sn(fd, 'role'), priority: sn(fd, 'priority'), weightGroup: sn(fd, 'weightGroup'), legalRef: sn(fd, 'legalRef'), subtitle: sn(fd, 'subtitle') };
  const lvl = num(fd, 'controlLevel', 'سطح کنترل'); if (lvl !== null) p.controlLevel = lvl;
  if (fd.has('plannedDay')) p.plannedDay = num(fd, 'plannedDay', 'روز برنامه');
  if (fd.has('plannedDateOverride')) p.plannedDateOverride = sn(fd, 'plannedDateOverride');
  return p;
}
export async function addItemAction(fd: FD) { await act(bk(fd), async (c) => await cl.addItem(c, s(fd, 'projectId'), s(fd, 'sectionId'), planning(fd) as never), 'آیتم اضافه شد'); }
export async function updateItemAction(fd: FD) { await act(bk(fd), async (c) => await cl.updateItem(c, s(fd, 'projectId'), s(fd, 'id'), planning(fd)), 'ذخیره شد'); }
export async function deleteItemAction(fd: FD) { await act(bk(fd), async (c) => await cl.deleteItem(c, s(fd, 'projectId'), s(fd, 'id')), 'آیتم حذف شد'); }
export async function moveItemAction(fd: FD) { await act(bk(fd), async (c) => await cl.moveItem(c, s(fd, 'projectId'), s(fd, 'id'), s(fd, 'toSectionId')), 'منتقل شد'); }
export async function reorderItemAction(fd: FD) {
  await act(bk(fd), async (c) => {
    const info = await cl.getChecklist(c, s(fd, 'projectId'));
    const sec = info.items.find((i) => i.id === s(fd, 'id'))?.sectionId; if (!sec) throw invalid('آیتم پیدا نشد');
    const ids = info.items.filter((i) => i.sectionId === sec).sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.id);
    const at = ids.indexOf(s(fd, 'id')); const to = s(fd, 'dir') === 'up' ? at - 1 : at + 1;
    if (to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    await cl.reorderItems(c, s(fd, 'projectId'), sec, ids);
  });
}
export async function reorderSectionAction(fd: FD) {
  await act(bk(fd), async (c) => {
    const info = await cl.getChecklist(c, s(fd, 'projectId'));
    const ids = info.sections.map((x) => x.id); const at = ids.indexOf(s(fd, 'id')); const to = s(fd, 'dir') === 'up' ? at - 1 : at + 1;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    await cl.reorderSections(c, s(fd, 'projectId'), ids);
  });
}
export async function outOfContractAction(fd: FD) { await act(bk(fd), async (c) => await cl.setOutOfContract(c, s(fd, 'projectId'), s(fd, 'id'), s(fd, 'value') === '1'), 'ذخیره شد'); }
export async function assignAction(fd: FD) {
  await act(bk(fd), async (c) => {
    const filter: Record<string, unknown> = {};
    if (sn(fd, 'role')) filter.role = s(fd, 'role');
    if (sn(fd, 'sectionId')) filter.sectionId = s(fd, 'sectionId');
    if (s(fd, 'onlyUnassigned') === '1') filter.onlyUnassigned = true;
    const ids = fd.getAll('itemId').map(String); if (ids.length) filter.itemIds = ids;
    return await cl.assignItems(c, s(fd, 'projectId'), filter, sn(fd, 'assigneeId'));
  }, 'ارجاع انجام شد');
}
export async function publishAction(fd: FD) {
  await act(bk(fd), async (c) => { const r = await cl.publishItems(c, s(fd, 'projectId'), fd.getAll('itemId').map(String).length ? fd.getAll('itemId').map(String) : undefined); if (r && r.unassigned) throw new DalError('INVALID', `${r.unassigned} آیتم بدون مجری است؛ ابتدا مجری تعیین کنید`); }, 'منتشر شد');
}
export async function unpublishAction(fd: FD) { await act(bk(fd), async (c) => await cl.unpublishItems(c, s(fd, 'projectId'), fd.getAll('itemId').map(String).length ? fd.getAll('itemId').map(String) : undefined), 'از انتشار خارج شد'); }
export async function saveTemplateAction(fd: FD) {
  await act(bk(fd), async (c) => await cl.saveChecklistAsTemplate(c, s(fd, 'projectId'), { name: s(fd, 'name'), visibility: s(fd, 'visibility') === 'PRIVATE' ? 'PRIVATE' : 'FIRM' }), 'قالب ذخیره شد');
}

// ---------- execution ----------
export async function executeAction(fd: FD) {
  await act(back(fd), async (c) => {
    const p: Record<string, unknown> = {};
    if (fd.has('status')) p.status = s(fd, 'status');
    const prog = num(fd, 'progress', 'درصد پیشرفت'); if (prog !== null) p.progress = prog;
    if (fd.has('doneDate')) p.doneDate = sn(fd, 'doneDate');
    if (fd.has('docs')) p.docs = sn(fd, 'docs');
    if (fd.has('amountRial')) { const raw = s(fd, 'amountRial'); const a = parseAmount(raw); if (raw && a === null) throw invalid('مبلغ نامعتبر است'); p.amountRial = a; }
    if (fd.has('mismatch')) p.mismatch = s(fd, 'mismatch');
    if (fd.has('correctiveAction')) p.correctiveAction = sn(fd, 'correctiveAction');
    if (fd.has('notes')) p.notes = sn(fd, 'notes');
    const wp: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith('wp:') && typeof v === 'string') wp[k.slice(3)] = v;
    if (Object.keys(wp).length) p.wp = wp;
    await ex.updateExecution(c, s(fd, 'id'), p);
  }, 'ذخیره شد');
}
export async function saveRegisterAction(fd: FD) {
  await act(back(fd), async (c) => {
    const rows: Record<string, string>[] = [];
    for (const [k, v] of fd.entries()) {
      const m = /^reg:(\d+):(.+)$/.exec(k);
      if (!m || typeof v !== 'string') continue;
      (rows[Number(m[1])] ??= {})[m[2]] = v;
    }
    await ex.updateExecution(c, s(fd, 'id'), { reg: rows.filter(Boolean) });
  }, 'جدول ذخیره شد');
}
export async function approveAction(fd: FD) { await act(back(fd), async (c) => await ex.setApproval(c, s(fd, 'id'), s(fd, 'level') === 'MANAGER' ? 'MANAGER' : 'SUPERVISOR', s(fd, 'on') === '1'), 'ثبت شد'); }
export async function uploadEvidenceAction(fd: FD) {
  await act(back(fd), async (c) => {
    const f = fd.get('file');
    if (!(f instanceof File) || f.size === 0) throw invalid('فایلی انتخاب نشده است');
    await ex.addEvidence(c, s(fd, 'id'), { name: f.name, bytes: Buffer.from(await f.arrayBuffer()), mime: f.type || null });
  }, 'فایل ثبت شد');
}
void getCtx; void withParam;

export async function riskAction(fd: FD) {
  await act(back(fd), async (c) => {
    const method = sn(fd, 'riskMethod');
    const sc = (k: string) => { const n = num(fd, k, 'امتیاز'); return n; };
    await cl.updateItem(c, s(fd, 'projectId'), s(fd, 'id'), { riskMethod: method, riskP: method ? sc('riskP') : null, riskI: method ? sc('riskI') : null, riskL: method ? sc('riskL') : null });
  }, 'ریسک ثبت شد');
}
export async function suggestAssignAction(fd: FD) {
  await act(back(fd), async (c) => {
    const pid = s(fd, 'projectId');
    const info = await cl.getChecklist(c, pid);
    const team = info.team ? (await listTeams(c)).find((t) => t.id === info.team!.id) : null;
    if (!team) throw invalid('ابتدا تیم پروژه را تعیین کنید');
    const sugg = suggestByRole(info.items, team.members.map((m) => ({ userId: m.userId, fullName: m.fullName, jobRole: m.jobRole })));
    let n = 0;
    for (const [role, uid] of Object.entries(sugg)) if (uid) { const r = await cl.assignItems(c, pid, { role, onlyUnassigned: true }, uid); n += r?.changed ?? 0; }
    if (!n) throw invalid('هیچ آیتمی با «سمت کاری» اعضا هم‌خوانی نداشت؛ دستی ارجاع دهید');
  }, 'ارجاع بر اساس سمت کاری انجام شد');
}

// ---------- firm-written checklists (custom templates) ----------
import * as ct from '@/lib/dal/custom-templates';
const guideTarget = (fd: FD) => ({ kind: s(fd, 'kind') === 'module' ? 'module' as const : 'item' as const, id: s(fd, 'id') });

export async function createCustomSetAction(fd: FD) {
  let id = '';
  await act('/templates/custom', async (c) => { id = (await ct.createCustomSet(c, { name: s(fd, 'name'), category: sn(fd, 'category'), instructions: sn(fd, 'instructions') })).setId; });
  redirect(`/templates/${id}?ok=${encodeURIComponent('چک‌لیست ساخته شد؛ حالا بخش‌ها و آیتم‌ها را اضافه کنید')}`);
}
export async function updateCustomSetAction(fd: FD) {
  const id = s(fd, 'id');
  await act(`/templates/${id}`, async (c) => await ct.updateCustomSet(c, id, { name: s(fd, 'name'), category: sn(fd, 'category'), instructions: sn(fd, 'instructions') }), 'ذخیره شد');
}
export async function deleteCustomSetAction(fd: FD) {
  await act('/templates/custom', async (c) => await ct.deleteCustomSet(c, s(fd, 'id')));
  redirect(`/templates/custom?ok=${encodeURIComponent('چک‌لیست حذف شد (چک‌لیست‌های پروژه‌ها دست‌نخورده ماندند)')}`);
}
export async function addCustomModuleAction(fd: FD) {
  const setId = s(fd, 'setId');
  await act(`/templates/${setId}`, async (c) => await ct.addCustomModule(c, setId, { title: s(fd, 'title'), instructions: sn(fd, 'instructions') }), 'بخش اضافه شد');
}
export async function updateCustomModuleAction(fd: FD) {
  const id = s(fd, 'id');
  await act(`/templates/module/${id}`, async (c) => await ct.updateCustomModule(c, id, { title: s(fd, 'title'), instructions: sn(fd, 'instructions') }), 'ذخیره شد');
}
export async function deleteCustomModuleAction(fd: FD) {
  const setId = s(fd, 'setId');
  await act(`/templates/${setId}`, async (c) => await ct.deleteCustomModule(c, s(fd, 'id')), 'بخش حذف شد');
}
const itemInput = (fd: FD) => ({ title: s(fd, 'title'), subtitle: sn(fd, 'subtitle'), instruction: sn(fd, 'instruction'), role: sn(fd, 'role'), priority: sn(fd, 'priority'), legalRef: sn(fd, 'legalRef'), columns: s(fd, 'columns') });
export async function addCustomItemAction(fd: FD) {
  const mid = s(fd, 'moduleId');
  await act(`/templates/module/${mid}`, async (c) => await ct.addCustomItem(c, mid, itemInput(fd)), 'آیتم اضافه شد');
}
export async function updateCustomItemAction(fd: FD) {
  const id = s(fd, 'id');
  await act(`/templates/item/${id}`, async (c) => await ct.updateCustomItem(c, id, itemInput(fd)), 'ذخیره شد');
}
export async function deleteCustomItemAction(fd: FD) {
  const mid = s(fd, 'moduleId');
  await act(`/templates/module/${mid}`, async (c) => await ct.deleteCustomItem(c, s(fd, 'id')), 'آیتم حذف شد');
}
export async function addGuideFileAction(fd: FD) {
  await act(back(fd), async (c) => {
    const f = fd.get('file');
    if (!(f instanceof File) || f.size === 0) throw invalid('فایلی انتخاب نشده است');
    await ct.addGuideFile(c, guideTarget(fd), { name: f.name, bytes: Buffer.from(await f.arrayBuffer()) });
  }, 'پیوست اضافه شد');
}
export async function removeGuideFileAction(fd: FD) {
  await act(back(fd), async (c) => await ct.removeGuideFile(c, guideTarget(fd), s(fd, 'file')), 'پیوست حذف شد');
}
export async function requestCustomChecklistAction(fd: FD) {
  await act('/templates/custom', async (c) => await ct.requestCustomChecklist(c, { title: s(fd, 'title'), note: sn(fd, 'note') }), 'درخواست برای مدیر موسسه ارسال شد');
}

// ---------- مالی (فقط مدیر موسسه) ----------
export async function setFeeAction(fd: FD) { await act(back(fd), async (c) => await fin.setProjectFee(c, s(fd, 'projectId'), s(fd, 'fee')), 'حق‌الزحمه ذخیره شد'); }
export async function addPaymentAction(fd: FD) { await act(back(fd), async (c) => await fin.addPayment(c, s(fd, 'projectId'), { amount: s(fd, 'amount'), date: s(fd, 'date'), method: s(fd, 'method'), note: s(fd, 'note') }), 'دریافتی ثبت شد'); }
export async function deletePaymentAction(fd: FD) { await act(back(fd), async (c) => await fin.deletePayment(c, s(fd, 'id')), 'دریافتی حذف شد'); }

// ---------- قراردادها (فقط مدیر موسسه) ----------
async function contractFile(fd: FD) { const f = fd.get('file'); return f instanceof File && f.size > 0 ? { name: f.name, bytes: Buffer.from(await f.arrayBuffer()), mime: f.type || null } : null; }
const contractInput = async (c: Parameters<typeof crm.listProjects>[0], fd: FD): Promise<ctr.ContractInput> => {
  const projectId = s(fd, 'projectId') || null;
  const customerId = projectId ? ((await crm.listProjects(c)).find((p) => p.id === projectId)?.customerId ?? s(fd, 'customerId')) : s(fd, 'customerId');
  return { customerId, projectId, title: s(fd, 'title'), startDate: s(fd, 'startDate'), endDate: s(fd, 'endDate'), amount: s(fd, 'amount'), status: s(fd, 'status') || 'ACTIVE', notes: s(fd, 'notes') };
};
export async function createContractAction(fd: FD) { const file = await contractFile(fd); await act(back(fd), async (c) => await ctr.createContract(c, await contractInput(c, fd), file), 'قرارداد ثبت شد'); }
export async function updateContractAction(fd: FD) { const file = await contractFile(fd); await act(back(fd), async (c) => await ctr.updateContract(c, s(fd, 'id'), await contractInput(c, fd), file), 'قرارداد ذخیره شد'); }
export async function deleteContractAction(fd: FD) { await act('/contracts', async (c) => await ctr.deleteContract(c, s(fd, 'id')), 'قرارداد حذف شد'); }

// ---------- صورت‌های مالی مشتری ----------
const finInput = (fd: FD): fs.UploadInput => ({ kind: s(fd, 'kind'), periodEnd: s(fd, 'periodEnd'), periodLabel: s(fd, 'periodLabel'), software: s(fd, 'software'), note: s(fd, 'note') });
export async function uploadStatementAction(fd: FD) {
  const f = fd.get('file'); const file = f instanceof File ? { name: f.name, bytes: Buffer.from(await f.arrayBuffer()) } : { name: '', bytes: Buffer.alloc(0) };
  const r = await act(back(fd), async (c) => await fs.uploadStatement(c, s(fd, 'projectId'), finInput(fd), file));
  redirect(withParam(back(fd), 'ok', `صورت مالی بارگذاری شد (${r.rows.toLocaleString('fa-IR')} ردیف)${r.warnings.length ? ' — ' + r.warnings.join('؛ ') : ''}`));
}
export async function addRemarkAction(fd: FD) { await act(back(fd), async (c) => await fs.addRemark(c, s(fd, 'statementId'), { lineId: s(fd, 'lineId') || null, itemId: s(fd, 'itemId') || null, text: s(fd, 'text') }), 'ایراد ثبت شد'); }
export async function setRemarkStatusAction(fd: FD) { await act(back(fd), async (c) => await fs.setRemarkStatus(c, s(fd, 'id'), s(fd, 'status') === 'RESOLVED' ? 'RESOLVED' : 'OPEN'), 'ذخیره شد'); }
export async function deleteStatementAction(fd: FD) { await act(back(fd), async (c) => await fs.deleteStatement(c, s(fd, 'id')), 'صورت مالی حذف شد'); }
export async function createUploadLinkAction(fd: FD) { const pid = s(fd, 'projectId'); await act(back(fd), async (c) => await fs.createUploadLink(c, pid, { days: s(fd, 'days'), note: s(fd, 'note') }), 'لینک ساخته شد'); }
export async function revokeUploadLinkAction(fd: FD) { await act(back(fd), async (c) => await fs.revokeUploadLink(c, s(fd, 'id')), 'لینک باطل شد'); }

export async function saveConclusionAction(fd: FD) { await act(back(fd), async (c) => await pr.saveConclusion(c, s(fd, 'projectId'), fd.get('conclusion')), 'نتیجه‌گیری ذخیره شد'); }
export async function addMeetingAction(fd: FD) { await act(back(fd), async (c) => await pr.addMeeting(c, s(fd, 'projectId'), { date: s(fd, 'date'), title: s(fd, 'title'), attendees: sn(fd, 'attendees'), summary: s(fd, 'summary'), decisions: sn(fd, 'decisions') }), 'جلسه ثبت شد'); }
export async function deleteMeetingAction(fd: FD) { await act(back(fd), async (c) => await pr.deleteMeeting(c, s(fd, 'id')), 'جلسه حذف شد'); }

// ---------- ورود دومرحله‌ای ----------
export async function twofaStartAction(_fd: FD) { await act('/account', async (c) => { await tf.twofaStart(c, BRAND.product); }); redirect('/account'); }
export async function twofaConfirmAction(fd: FD) { await act('/account', async (c) => await tf.twofaConfirm(c, s(fd, 'code')), 'ورود دومرحله‌ای فعال شد'); }
export async function twofaDisableAction(fd: FD) { await act('/account', async (c) => await tf.twofaDisable(c, s(fd, 'password'), s(fd, 'code'), (h, p) => bcrypt.compareSync(p, h)), 'ورود دومرحله‌ای غیرفعال شد'); }
export async function twofaResetAction(fd: FD) { await act('/admin/users', async (c) => await tf.twofaReset(c, s(fd, 'id')), 'ورود دومرحله‌ای این کاربر بازنشانی شد'); }
export async function changeOwnPasswordAction(fd: FD) {
  if (s(fd, 'password') !== s(fd, 'password2')) redirect('/account?err=' + encodeURIComponent('گذرواژه و تکرار آن یکی نیست'));
  await act('/account', async (c) => await adm.setPassword(c, c.userId, s(fd, 'password')), 'گذرواژه تغییر کرد');
}

// ---------- ساعت کار ----------
export async function logTimeAction(fd: FD) { await act(back(fd), async (c) => await tm.logTime(c, s(fd, 'projectId'), { date: s(fd, 'date'), duration: s(fd, 'duration'), note: s(fd, 'note') }), 'ساعت کار ثبت شد'); }
export async function deleteTimeEntryAction(fd: FD) { await act(back(fd), async (c) => await tm.deleteTimeEntry(c, s(fd, 'id')), 'حذف شد'); }
export async function setBudgetAction(fd: FD) { await act(back(fd), async (c) => await tm.setBudget(c, s(fd, 'projectId'), s(fd, 'hours')), 'بودجه‌ی زمان ذخیره شد'); }
export async function setAllocationAction(fd: FD) { await act(back(fd), async (c) => await tm.setAllocation(c, s(fd, 'projectId'), s(fd, 'userId'), s(fd, 'hours')), 'برنامه‌ریزی ذخیره شد'); }

// ---------- انتقال به سال بعد ----------
export async function rollForwardAction(fd: FD) {
  const id = s(fd, 'projectId'); let to = '';
  await act(`/projects/${id}`, async (c) => { const r = await rf.rollForward(c, id, { year: num(fd, 'year', 'سال') ?? undefined, startDate: s(fd, 'startDate') || undefined, keepAssignees: s(fd, 'keepAssignees') === '1' }); to = `/projects/${r.projectId}`; });
  redirect(withParam(to, 'ok', 'پروژه‌ی سال جدید ساخته شد. چک‌لیست آن پیش‌نویس است؛ پس از بازبینی منتشر کنید'));
}

// ---------- یادآوری و اتوماسیون ----------
export async function saveReminderSettingsAction(fd: FD) {
  const on = (k: string) => fd.get(k) === '1';
  await act('/admin/reminders', async (c) => await rm.setReminderSettings(c, { enabled: on('enabled'), email: on('email'), sms: on('sms'), dueSoonDays: num(fd, 'dueSoonDays', 'روز') ?? 3, ticketHours: num(fd, 'ticketHours', 'ساعت') ?? 48, contractDays: num(fd, 'contractDays', 'روز') ?? 30,
    kinds: { items: on('k_items'), approvals: on('k_approvals'), tickets: on('k_tickets'), contracts: on('k_contracts'), receivables: on('k_receivables') } }), 'تنظیمات یادآوری ذخیره شد');
}
export async function runRemindersNowAction(_fd: FD) {
  let msg = '';
  await act('/admin/reminders', async (c) => { need(c, 'email.settings'); const r = await rm.runReminders(c.db, { tenantId: c.tenantId ?? undefined, force: true }); msg = r.tenants === 0 ? 'یادآوری در تنظیمات خاموش است' : `${r.sent} یادآوری ارسال شد (${r.skipped} مورد امروز قبلاً ارسال شده بود)`; });
  redirect(withParam('/admin/reminders', 'ok', msg));
}

// ---------- امضای الکترونیک ----------
async function signRedirect(back: string, token: string, emailed: boolean): Promise<never> { redirect(withParam(withParam(back, 'sign', token), 'emailed', emailed ? '1' : '0') + '#sign'); }
export async function requestReportSignAction(fd: FD) {
  const id = s(fd, 'projectId'); const here = `/projects/${id}`; let r: { token: string; emailed: boolean } | null = null;
  await act(here, async (c) => {
    const d = await pr.projectReportData(c, id, 'CLIENT'); const buf = await buildReportDocx(d);
    r = await sg.createSignatureRequest(c, { kind: 'REPORT', refId: id, signerName: s(fd, 'signerName'), signerEmail: s(fd, 'signerEmail'), signerMobile: s(fd, 'signerMobile'), reportBytes: buf, reportTitle: `گزارش رسیدگی - ${d.customerName} - ${toFaDigits(String(d.year))}`, reportLines: [`مشتری: ${d.customerName}`, `سال مالی: ${toFaDigits(String(d.year))}`] });
  });
  if (r) await signRedirect(here, (r as { token: string }).token, (r as { emailed: boolean }).emailed);
}
export async function requestContractSignAction(fd: FD) {
  const id = s(fd, 'contractId'); let r: { token: string; emailed: boolean } | null = null;
  await act('/contracts', async (c) => { r = await sg.createSignatureRequest(c, { kind: 'CONTRACT', refId: id, signerName: s(fd, 'signerName'), signerEmail: s(fd, 'signerEmail'), signerMobile: s(fd, 'signerMobile') }); });
  if (r) await signRedirect('/contracts', (r as { token: string }).token, (r as { emailed: boolean }).emailed);
}
export async function cancelSignAction(fd: FD) { await act(back(fd), async (c) => await sg.cancelSignatureRequest(c, s(fd, 'id')), 'درخواست لغو شد'); }
export async function renewSignAction(fd: FD) {
  const b = back(fd); let token = '';
  await act(b, async (c) => { token = (await sg.renewSignatureLink(c, s(fd, 'id'))).token; });
  await signRedirect(b, token, false);
}

// ---------- کنترل کیفیت و استقلال ----------
export async function declareIndependenceAction(fd: FD) {
  const year = s(fd, 'year'); const b = `/quality?year=${encodeURIComponent(year)}`;
  await act(b, async (c) => await qc.declareIndependence(c, { year, projectId: sn(fd, 'projectId'), hasConflict: s(fd, 'hasConflict') === '1', note: s(fd, 'note') }), 'اظهار استقلال ثبت شد');
}
export async function saveQcReviewAction(fd: FD) {
  const year = s(fd, 'year');
  await act(`/quality?year=${encodeURIComponent(year)}#qc`, async (c) => await qc.saveQcReview(c, year, s(fd, 'itemKey'), s(fd, 'status'), s(fd, 'note')), 'ذخیره شد');
}

// ---------- دستیار ----------
export async function createSuggestedRequestsAction(fd: FD) {
  const id = s(fd, 'projectId'); const b = `/projects/${id}#assistant`; let res = { made: 0, skipped: 0 };
  await act(b, async (c) => { res = await as_.createSuggestedRequests(c, id, fd.getAll('key').map(String), sn(fd, 'dueDate')); });
  redirect(withParam(b, 'ok', `${res.made} درخواست مدرک برای مشتری ساخته شد${res.skipped ? ` (${res.skipped} مورد قبلاً خواسته شده بود)` : ''}`) );
}

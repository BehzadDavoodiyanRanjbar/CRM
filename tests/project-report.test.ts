import { beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { makeWorld, type World } from './helpers/world';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import * as pr from '@/lib/dal/project-report';
import { DalError } from '@/lib/dal/core';
import { buildReportDocx } from '@/lib/report/docx';
import { draftConclusion } from '@/lib/report/conclusion';

let w: World; let first = ''; let second = '';
const SECRET_NOTE = 'یادداشت-محرمانه-رسیدگی‌کننده'; const SECRET_MEET = 'جلسه-محرمانه-داخلی'; const OPEN_ACTION = 'اصلاح-سند-۱۲۳';
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
const xml = async (buf: Buffer) => await (await JSZip.loadAsync(buf)).file('word/document.xml')!.async('string');

beforeAll(async () => {
  w = await makeWorld(); const { a } = w;
  const built = await cl.getChecklist(a.sup, a.projectId);
  await cl.assignItems(a.sup, a.projectId, {}, a.staff.userId); await cl.publishItems(a.sup, a.projectId);
  first = built.items[0].id; second = built.items[1].id;
  await ex.updateExecution(a.staff, first, { status: 'DONE', notes: SECRET_NOTE, mismatch: 'MAJOR', amountRial: 5_000_000, correctiveAction: OPEN_ACTION });
  await ex.updateExecution(a.staff, second, { status: 'DONE' });
  await pr.addMeeting(a.sup, a.projectId, { date: '1403/02/10', title: 'جلسه‌ی بررسی', attendees: 'علی، رضا', summary: SECRET_MEET, decisions: 'تصمیم نمونه' });
}, 180000);

describe('گزارش رسیدگی پروژه', () => {
  it('نسخه‌ی مشتری هیچ داده‌ی فقط‌داخلی ندارد، نسخه‌ی داخلی دارد', async () => {
    const c = await pr.projectReportData(w.a.manager, w.a.projectId, 'CLIENT');
    const i = await pr.projectReportData(w.a.manager, w.a.projectId, 'INTERNAL');
    const all = (d: typeof c) => d.sections.flatMap((s) => s.items);
    expect(all(c).every((x) => x.notes === null && x.assignee === null && x.qcLabel === null && x.riskLabel === null)).toBe(true);
    expect(c.meetings).toEqual([]); expect(c.topRisks).toEqual([]);
    expect(all(i).some((x) => x.notes === SECRET_NOTE)).toBe(true);
    expect(i.meetings.length).toBe(1); expect(i.meetings[0].summary).toBe(SECRET_MEET);
    expect(c.findings.length).toBe(1); expect(c.findingsAmountRial).toBe(5_000_000);
    expect(c.summary.total).toBeGreaterThan(2); expect(c.summary.done).toBe(1);
  });

  it('فایل Word معتبر است و متن داخلی فقط در نسخه‌ی داخلی است', async () => {
    const c = await pr.projectReportData(w.a.manager, w.a.projectId, 'CLIENT');
    const i = await pr.projectReportData(w.a.manager, w.a.projectId, 'INTERNAL');
    const bc = await buildReportDocx(c); const bi = await buildReportDocx(i);
    expect(bc.subarray(0, 2).toString()).toBe('PK'); expect(bi.subarray(0, 2).toString()).toBe('PK');
    const xc = await xml(bc); const xi = await xml(bi);
    for (const x of [xc, xi]) { expect(x).toContain('گزارش رسیدگی'); expect(x).toContain(c.customerName); expect(x).toContain(OPEN_ACTION); expect(x).toContain('w:bidi'); expect(x).toContain('w:rtl'); }
    expect(xc).not.toContain(SECRET_NOTE); expect(xc).not.toContain(SECRET_MEET); expect(xc).not.toContain('نسخه‌ی داخلی');
    expect(xi).toContain(SECRET_NOTE); expect(xi).toContain(SECRET_MEET); expect(xi).toContain('نسخه‌ی داخلی');
  });

  it('نتیجه‌گیری: پیش‌نویس خودکار با هشدار، پس از ذخیره متن کاربر', async () => {
    const d0 = await pr.projectReportData(w.a.manager, w.a.projectId, 'CLIENT');
    expect(d0.conclusion.isDraft).toBe(true); expect(d0.conclusion.text).toContain('مغایرت');
    expect(await xml(await buildReportDocx(d0))).toContain('پیش‌نویس خودکار');
    await pr.saveConclusion(w.a.sup, w.a.projectId, 'نتیجه‌ی نهایی نوشته‌شده توسط مسئول پرونده');
    const d1 = await pr.projectReportData(w.a.manager, w.a.projectId, 'CLIENT');
    expect(d1.conclusion).toEqual({ text: 'نتیجه‌ی نهایی نوشته‌شده توسط مسئول پرونده', isDraft: false });
    expect(await xml(await buildReportDocx(d1))).not.toContain('پیش‌نویس خودکار');
    expect((await pr.conclusionForForm(w.a.manager, w.a.projectId, true)).fresh).toBe(true);
  });

  it('پیش‌نویس خودکار نظر حرفه‌ای (مقبول/مشروط/مردود) نمی‌دهد', async () => {
    const t = draftConclusion(await pr.projectReportData(w.a.manager, w.a.projectId, 'CLIENT'));
    expect(t).not.toMatch(/نظر مقبول|نظر مشروط|مردود|عدم اظهار/);
  });

  it('دسترسی: کارشناس، سرپرست تیم دیگر و موسسه‌ی دیگر ممنوع', async () => {
    const { a, b } = w;
    expect(await err(() => pr.projectReportData(a.staff, a.projectId, 'CLIENT'))).toBe('FORBIDDEN');
    expect(await err(() => pr.addMeeting(a.staff, a.projectId, { date: '1403/02/10', title: 'x', summary: 'y' }))).toBe('FORBIDDEN');
    expect(await err(() => pr.projectReportData(a.sup2, a.projectId, 'INTERNAL'))).toBe('FORBIDDEN');
    expect(await err(() => pr.projectReportData(b.manager, a.projectId, 'CLIENT'))).toBe('NOT_FOUND');
    expect(await err(() => pr.listMeetings(b.manager, a.projectId))).toBe('NOT_FOUND');
  });

  it('جلسه: تاریخ نامعتبر رد می‌شود؛ حذف فقط مدیر یا ثبت‌کننده', async () => {
    const { a } = w;
    expect(await err(() => pr.addMeeting(a.sup, a.projectId, { date: 'abc', title: 'x', summary: 'y' }))).toBe('INVALID');
    expect(await err(() => pr.addMeeting(a.sup, a.projectId, { date: '1403/02/11', title: '', summary: 'y' }))).toBe('INVALID');
    const id = (await pr.addMeeting(a.manager, a.projectId, { date: '1403/02/11', title: 'دوم', summary: 'خلاصه' })).id;
    expect(await err(() => pr.deleteMeeting(a.sup, id))).toBe('FORBIDDEN');
    expect(await err(() => pr.deleteMeeting(a.manager, id))).toBe('OK');
    expect((await pr.listMeetings(a.manager, a.projectId)).length).toBe(1);
  });
});

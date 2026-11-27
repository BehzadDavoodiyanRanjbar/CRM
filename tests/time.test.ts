import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeWorld, TODAY, type World } from './helpers/world';
import * as tm from '@/lib/dal/time';
import { updateUser, listUsers } from '@/lib/dal/admin';
import { addPayment, setProjectFee } from '@/lib/dal/finance';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48);
let w: World;
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); }, 180000);

describe('duration parsing', () => {
  it('accepts hours, decimals and h:mm, Persian digits', () => {
    expect(tm.parseDuration('2:30')).toBe(150); expect(tm.parseDuration('۲٫۵')).toBe(150); expect(tm.parseDuration('1.25')).toBe(75); expect(tm.parseDuration('۰:۴۵')).toBe(45);
  });
  it('rejects junk, zero and > 16h', () => {
    for (const bad of ['', 'abc', '0', '17', '1:75', '-2']) expect(() => tm.parseDuration(bad)).toThrow();
  });
  it('week starts on Saturday', () => { expect(tm.weekStartOf('1403/02/12')).toBe('1403/02/08'); expect(tm.weekStartOf('1403/02/08')).toBe('1403/02/08'); });
});

describe('time entries', () => {
  it('staff logs own time on a project of own team only', async () => {
    const { a, b } = w;
    await tm.logTime(a.staff, a.projectId, { date: TODAY, duration: '2:30', note: 'رسیدگی' });
    expect(await err(() => tm.logTime(a.staff2, a.projectId, { date: TODAY, duration: '1' }))).toBe('FORBIDDEN'); // other team
    expect(await err(() => tm.logTime(b.staff, a.projectId, { date: TODAY, duration: '1' }))).not.toBe('OK');      // other firm
    expect(await err(() => tm.logTime(a.staff, a.projectId, { date: '1403/02/13', duration: '1' }))).toBe('INVALID'); // future
    expect(await err(() => tm.logTime(a.staff, a.projectId, { date: 'x', duration: '1' }))).toBe('INVALID');
  });
  it('a day cannot exceed 24 hours', async () => {
    const { a } = w;
    await tm.logTime(a.sup, a.projectId, { date: '1403/02/01', duration: '16' });
    expect(await err(() => tm.logTime(a.sup, a.projectId, { date: '1403/02/01', duration: '9' }))).toBe('INVALID');
    await tm.logTime(a.sup, a.projectId, { date: '1403/02/01', duration: '8' });
  });
  it('my time lists only my own entries for the week', async () => {
    const r = await tm.myTime(w.a.staff, { from: '1403/02/08', to: '1403/02/14' });
    expect(r.total).toBe(150); expect(r.entries).toHaveLength(1); expect(r.entries[0].note).toBe('رسیدگی');
    expect((await tm.myTime(w.a.staff2)).entries).toHaveLength(0);
  });
  it('only the owner or a time manager can delete an entry', async () => {
    const { a, b } = w;
    const id = (await tm.logTime(a.staff, a.projectId, { date: '1403/02/05', duration: '1' })).id;
    expect(await err(() => tm.deleteTimeEntry(a.staff2, id))).toBe('FORBIDDEN');
    expect(await err(() => tm.deleteTimeEntry(b.manager, id))).toBe('NOT_FOUND');
    await tm.deleteTimeEntry(a.staff, id);
    const id2 = (await tm.logTime(a.staff, a.projectId, { date: '1403/02/05', duration: '1' })).id;
    await tm.deleteTimeEntry(a.manager, id2);
  });
});

describe('budget, allocation, load', () => {
  it('staff cannot manage; supervisor/manager can', async () => {
    const { a } = w;
    expect(await err(() => tm.setBudget(a.staff, a.projectId, '10'))).toBe('FORBIDDEN');
    expect(await err(() => tm.projectTime(a.staff, a.projectId))).toBe('FORBIDDEN');
    expect(await err(() => tm.weeklyLoad(a.staff))).toBe('FORBIDDEN');
    await tm.setBudget(a.sup, a.projectId, '20');
    await tm.setAllocation(a.sup, a.projectId, a.staff.userId, '12');
    const v = await tm.projectTime(a.sup, a.projectId);
    expect(v.budgetMinutes).toBe(1200); expect(v.plannedMinutes).toBe(720); expect(v.actualMinutes).toBe(150 + 24 * 60);
    expect(v.overBudget).toBe(true);
    expect(v.people.every((p) => p.costRial === null)).toBe(true); // supervisor sees no costs
    await tm.setAllocation(a.sup, a.projectId, a.staff.userId, '');
    expect((await tm.projectTime(a.sup, a.projectId)).plannedMinutes).toBe(0);
    await tm.setAllocation(a.sup, a.projectId, a.staff.userId, '12');
  });
  it('allocation cannot target a client or another firm user', async () => {
    const { a, b } = w;
    expect(await err(() => tm.setAllocation(a.manager, a.projectId, b.staff.userId, '3'))).toBe('NOT_FOUND');
    expect(await err(() => tm.setBudget(b.manager, a.projectId, '3'))).toBe('NOT_FOUND');
  });
  it('weekly load uses capacity and remaining plan', async () => {
    const { a } = w;
    await updateUser(a.manager, a.staff.userId, { weeklyHours: '10' });
    const r = await tm.weeklyLoad(a.manager, TODAY);
    const me = r.rows.find((x) => x.userId === a.staff.userId)!;
    expect(r.from).toBe('1403/02/08'); expect(me.capacityMinutes).toBe(600); expect(me.weekMinutes).toBe(150); expect(me.loadPercent).toBe(25);
    expect(me.remainingPlannedMinutes).toBe(720 - 150); expect(me.weeksToClear).toBe(1);
  });
});

describe('rates and profitability (manager only)', () => {
  it('only the manager sets rates; supervisor cannot even call profitability', async () => {
    const { a } = w;
    expect(await err(() => updateUser(a.sup, a.staff.userId, { hourlyRate: '1000' }))).toBe('FORBIDDEN');
    expect(await err(() => tm.profitability(a.sup))).toBe('FORBIDDEN');
    expect(await err(() => updateUser(a.manager, a.staff.userId, { hourlyRate: 'abc' }))).toBe('INVALID');
    await updateUser(a.manager, a.staff.userId, { hourlyRate: '۴۰۰٬۰۰۰' });
    await updateUser(a.manager, a.sup.userId, { hourlyRate: '800000', mobile: '۰۹۱۲۱۲۳۴۵۶۷' });
    expect(await err(() => updateUser(a.manager, a.sup.userId, { mobile: '123' }))).toBe('INVALID');
    const u = (await listUsers(a.manager)).find((x) => x.id === a.sup.userId)!; expect(u.mobile).toBe('09121234567'); expect(u.hourlyRateRial).toBe(800000);
  });
  it('profit = fee − Σ hours × rate; cash margin uses received', async () => {
    const { a } = w;
    await setProjectFee(a.manager, a.projectId, '50000000');
    await addPayment(a.manager, a.projectId, { amount: '20000000', date: TODAY });
    const r = await tm.profitability(a.manager);
    const row = r.rows.find((x) => x.projectId === a.projectId)!;
    const cost = Math.round(2.5 * 400000 + 24 * 800000);
    expect(row.costRial).toBe(cost); expect(row.marginRial).toBe(50000000 - cost); expect(row.cashMarginRial).toBe(20000000 - cost);
    expect(row.minutes).toBe(150 + 1440); expect(row.feePerHourRial).toBe(Math.round(50000000 / (1590 / 60)));
    expect(r.usersWithoutRate).toBe(0);
  });
  it('another firm sees none of it', async () => {
    const r = await tm.profitability(w.b.manager);
    expect(r.rows.find((x) => x.projectId === w.a.projectId)).toBeUndefined();
  });
});

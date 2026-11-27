process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { makeWorld, type World } from './helpers/world';
import { schema } from '@/db';
import { DalError, need, canDo, type Ctx } from '@/lib/dal/core';
import { getUserAccess, setUserAccess } from '@/lib/dal/admin';
import { parsePerms, canWith, DELEGABLE } from '@/lib/permissions';
import * as inv from '@/lib/dal/invoices';

let w: World;
const codeOf = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
/** همان کاری که session.getCtx می‌کند: دسترسی اختصاصی را از پایگاه داده روی Ctx می‌گذارد */
const fresh = async (c: Ctx): Promise<Ctx> => { const u = (await c.db.select().from(schema.users).where(eq(schema.users.id, c.userId)))[0]; return { ...c, perms: parsePerms(u.permsJson) }; };
beforeAll(async () => { w = await makeWorld(); });

describe('per-employee access', () => {
  it('only the manager may read/set; other tenants and managers/clients are refused', async () => {
    expect(await codeOf(() => getUserAccess(w.a.staff, w.a.staff.userId))).toBe('FORBIDDEN');
    expect(await codeOf(() => getUserAccess(w.a.sup, w.a.staff.userId))).toBe('FORBIDDEN');
    expect(await codeOf(() => setUserAccess(w.b.manager, w.a.staff.userId, {}))).toBe('NOT_FOUND');
    expect(await codeOf(() => getUserAccess(w.a.manager, w.a.manager.userId))).toBe('INVALID');
  });
  it('grant and deny change what the employee can do; inherit/same-direction values are not stored', async () => {
    expect(canDo(w.a.staff, 'invoice.manage')).toBe(false); expect(await codeOf(() => inv.listInvoices(w.a.staff))).toBe('FORBIDDEN');
    const r = await setUserAccess(w.a.manager, w.a.staff.userId, { 'invoice.manage': 'grant', 'evidence.upload': 'deny', 'inbox.view': 'grant' /* نقش دارد؛ ذخیره نمی‌شود */, 'project.read': 'inherit' });
    expect(r).toEqual({ grant: 1, deny: 1 });
    const s = await fresh(w.a.staff);
    expect(canDo(s, 'invoice.manage')).toBe(true); expect(await codeOf(() => inv.listInvoices(s))).toBe('OK');
    expect(canDo(s, 'evidence.upload')).toBe(false); expect(await codeOf(() => need(s, 'evidence.upload'))).toBe('FORBIDDEN');
    expect(canDo(s, 'project.read')).toBe(true);
    expect(canDo(w.a.sup, 'invoice.manage')).toBe(false); // کاربر دیگر اثری نمی‌گیرد
  });
  it('sensitive actions can never be granted, even with forged data', async () => {
    await w.a.manager.db.update(schema.users).set({ permsJson: JSON.stringify({ grant: ['user.manage', 'tenant.manage', 'invoice.manage'], deny: [] }) }).where(eq(schema.users.id, w.a.staff.userId));
    const s = await fresh(w.a.staff); expect(canDo(s, 'user.manage')).toBe(false); expect(canDo(s, 'tenant.manage')).toBe(false); expect(canDo(s, 'invoice.manage')).toBe(true);
    expect(DELEGABLE.some((d) => ['user.manage', 'team.manage', 'tenant.manage', 'email.settings', 'item.approve.manager', 'portal.use'].includes(d.action))).toBe(false);
    expect(canWith('FIRM_MANAGER', { grant: [], deny: ['invoice.manage'] }, 'invoice.manage')).toBe(true); // مدیر قابل محدودسازی نیست
    expect(parsePerms('خراب')).toEqual({ grant: [], deny: [] });
  });
  it('resetting everything to inherit clears the stored value', async () => {
    await setUserAccess(w.a.manager, w.a.staff.userId, {});
    expect((await w.a.manager.db.select().from(schema.users).where(eq(schema.users.id, w.a.staff.userId)))[0].permsJson).toBeNull();
    expect(canDo(await fresh(w.a.staff), 'invoice.manage')).toBe(false);
  });
});

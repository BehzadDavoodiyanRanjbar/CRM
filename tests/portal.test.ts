process.env.MAIL_AUTOFLUSH = '0';
process.env.SESSION_SECRET ??= 'test-secret-test-secret-test-secret-test-secret';
process.env.UPLOAD_DIR = '.tmp-uploads-portal';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { eq } from 'drizzle-orm';
import { schema } from '@/db';
import { makeWorld, PW, TODAY, type World } from './helpers/world';
import * as admin from '@/lib/dal/admin';
import * as crm from '@/lib/dal/crm';
import * as cl from '@/lib/dal/checklists';
import * as ex from '@/lib/dal/execution';
import * as tpl from '@/lib/dal/templates';
import * as portal from '@/lib/dal/portal';
import * as sup from '@/lib/dal/support';
import * as nt from '@/lib/dal/notifications';
import { flushOutbox, getSmtpPublic, setSmtp, MAX_MAIL_ATTEMPTS } from '@/lib/mail';
import { DalError, type Ctx } from '@/lib/dal/core';

let w: World;
let cA1: Ctx, cA2: Ctx, cB1: Ctx;
let custA2: string, projA2: string;
const code = async (fn: () => unknown) => { try { await fn(); } catch (e) { return e instanceof DalError ? e.code : 'OTHER:' + String(e); } return 'OK'; };
const clientCtx = (userId: string, tenantId: string, customerId: string): Ctx => ({ db: w.db, userId, role: 'CLIENT', tenantId, customerId, today: TODAY });
const unread = async (c: Ctx, kind?: string) => (await nt.myNotifications(c)).filter((n) => !kind || n.kind === kind);

beforeAll(async () => {
  w = await makeWorld();
  const { a, b } = w;
  const c2 = await crm.createCustomer(a.manager, { name: 'مشتری دوم الف' } as never); custA2 = c2.id;
  const d2 = await crm.createDossier(a.manager, custA2, { type: 'TAX', title: 'پرونده‌ی دوم' });
  projA2 = (await crm.createProject(a.manager, d2.id, { year: 1403, startDate: '1403/01/01', teamId: a.otherTeamId })).id;
  const mk = async (f: typeof a, user: string, cust: string) => clientCtx((await portal.createClientUser(f.manager, cust, { username: user, password: PW, fullName: `مشتری ${user}`, email: `${user}@client.test` })).id, f.tenantId, cust);
  cA1 = (await mk(a, 'client_a1', a.customerId)); cA2 = (await mk(a, 'client_a2', custA2)); cB1 = (await mk(b, 'client_b1', b.customerId));
}, 120000);
afterAll(() => { rmSync('.tmp-uploads-portal', { recursive: true, force: true }); });

describe('client status mapping hides internal states', () => {
  it('maps every final status', async () => {
    expect(portal.clientStatusOf(null)).toBeNull();
    expect(portal.clientStatusOf('OUT_OF_CONTRACT')).toBeNull();
    expect(portal.clientStatusOf('DONE')).toBe('DONE');
    expect(portal.clientStatusOf('NOT_DONE')).toBe('NOT_STARTED');
    expect(portal.clientStatusOf('NEEDS_DOCS')).toBe('NEEDS_DOCS');
    for (const s of ['IN_PROGRESS', 'FOLLOW_UP', 'HAS_MISMATCH', 'CRITICAL', 'OVERDUE'] as const) expect(portal.clientStatusOf(s)).toBe('IN_PROGRESS');
  });
});

describe('a customer user cannot use any firm-internal function', () => {
  it('staff DAL is closed to CLIENT', async () => {
    const { a } = w;
    expect(await code(async () => await crm.listCustomers(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await crm.getCustomer(cA1, a.customerId))).toBe('FORBIDDEN');
    expect(await code(async () => await crm.loadProject(cA1, a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await crm.listProjects(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await cl.getChecklist(cA1, a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.myInbox(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await ex.projectDashboard(cA1, a.projectId))).toBe('FORBIDDEN');
    expect(await code(async () => await admin.listUsers(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await admin.listTeams(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await tpl.listSets(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.listTickets(cA1))).toBe('FORBIDDEN');
    expect(await code(async () => await getSmtpPublic(cA1))).toBe('FORBIDDEN');
  });
  it('staff cannot use the portal functions', async () => {
    expect(await code(async () => await portal.portalHome(w.a.manager))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.clientListTickets(w.a.sup))).toBe('FORBIDDEN');
  });
  it('a forged customerId does not help: another firm\'s customer id is rejected', async () => {
    const forged = clientCtx(cA1.userId, w.a.tenantId, w.b.customerId);
    expect(await code(async () => await portal.portalHome(forged))).toBe('FORBIDDEN');
  });
});

describe('portal project view', () => {
  it('shows only the customer\'s own projects', async () => {
    const h = await portal.portalHome(cA1);
    expect(h.projects.map((p) => p.id)).toEqual([w.a.projectId]);
    expect((await portal.portalHome(cA2)).projects.map((p) => p.id)).toEqual([projA2]);
    expect(await code(async () => await portal.portalProject(cA1, projA2))).toBe('NOT_FOUND');
    expect(await code(async () => await portal.portalProject(cA1, w.b.projectId))).toBe('NOT_FOUND');
    expect(await code(async () => await portal.portalProject(cB1, w.a.projectId))).toBe('NOT_FOUND');
  });
  it('items are hidden by default; only published + visible, non-out-of-contract items appear, with no internal data', async () => {
    const { a } = w;
    expect((await portal.portalProject(cA1, a.projectId)).items).toEqual([]);
    const items = (await cl.getChecklist(a.sup, a.projectId)).items;
    await cl.assignItems(a.sup, a.projectId, {}, a.staff.userId); await cl.publishItems(a.sup, a.projectId);
    await ex.updateExecution(a.staff, items[0].id, { status: 'DONE' });
    await ex.updateExecution(a.staff, items[1].id, { status: 'HAS_MISMATCH', mismatch: 'MAJOR', notes: 'SECRET-NOTE-XYZ', amountRial: 987654321 });
    await cl.setOutOfContract(a.sup, a.projectId, items[2].id, true);
    // still hidden: nothing marked visible yet
    expect((await portal.portalProject(cA1, a.projectId)).items).toEqual([]);
    expect(await code(async () => await portal.setClientVisible(a.sup2, a.projectId, [items[0].id], true))).toBe('FORBIDDEN');
    expect(await code(async () => await portal.setClientVisible(a.staff, a.projectId, [items[0].id], true))).toBe('FORBIDDEN');
    expect((await portal.setClientVisible(a.sup, a.projectId, [items[0].id, items[1].id, items[2].id, items[3].id], true)).changed).toBe(4);
    const view = await portal.portalProject(cA1, a.projectId);
    expect(view.items.map((i) => i.id).sort()).toEqual([items[0].id, items[1].id, items[3].id].sort()); // out-of-contract hidden
    expect(Object.keys(view.items[0]).sort()).toEqual(['id', 'plannedDate', 'section', 'status', 'statusLabel', 'title']);
    expect(view.items.find((i) => i.id === items[1].id)!.status).toBe('IN_PROGRESS'); // critical is not revealed
    const json = JSON.stringify(view);
    expect(json).not.toContain('SECRET-NOTE-XYZ'); expect(json).not.toContain('987654321'); expect(json).not.toContain('MISMATCH'); expect(json).not.toContain('CRITICAL');
    expect(view.progress).toBeGreaterThan(0);
    expect((await portal.clientVisibleIds(a.sup, a.projectId)).length).toBe(4);
    await portal.setClientVisible(a.sup, a.projectId, [items[3].id], false);
    expect((await portal.portalProject(cA1, a.projectId)).items.length).toBe(2);
  });
  it('cannot change visibility of another firm\'s items', async () => {
    const foreign = (await cl.getChecklist(w.b.manager, w.b.projectId)).items[0].id;
    expect(await code(async () => await portal.setClientVisible(w.a.manager, w.a.projectId, [foreign], true))).toBe('INVALID');
  });
});

describe('tickets', () => {
  let tid = '', tidNoProject = '';
  it('a ticket on a project notifies the supervisor of the project\'s team only', async () => {
    const { a } = w;
    tid = (await sup.clientCreateTicket(cA1, { subject: 'سؤال درباره‌ی اظهارنامه', body: 'لطفاً راهنمایی کنید', projectId: a.projectId })).id;
    expect((await unread(a.sup, 'TICKET_NEW')).length).toBe(1);
    expect((await unread(a.sup2, 'TICKET_NEW')).length).toBe(0);     // supervisor of the other team
    expect((await unread(a.manager, 'TICKET_NEW')).length).toBe(0);  // manager only as fallback
    expect((await unread(w.b.sup, 'TICKET_NEW')).length).toBe(0);
    expect((await unread(a.staff, 'TICKET_NEW')).length).toBe(0);
  });
  it('a ticket without a project goes to the supervisor of the customer\'s project team; managers only when there is no team', async () => {
    const { a } = w;
    tidNoProject = (await sup.clientCreateTicket(cA1, { subject: 'سؤال عمومی', body: 'سلام' })).id;
    expect((await unread(a.sup, 'TICKET_NEW')).length).toBe(2);
    expect((await unread(a.sup2, 'TICKET_NEW')).length).toBe(0);
    expect((await unread(a.manager, 'TICKET_NEW')).length).toBe(0);
    // customer A2's project belongs to the other team
    await sup.clientCreateTicket(cA2, { subject: 'تیکت مشتری دوم', body: 'x' });
    expect((await unread(a.sup2, 'TICKET_NEW')).length).toBe(1);
    expect((await unread(a.sup, 'TICKET_NEW')).length).toBe(2);
    // a customer without any project/team: the firm manager is notified
    const c3 = (await crm.createCustomer(a.manager, { name: 'مشتری بدون پروژه' } as never)).id;
    const u3 = clientCtx((await portal.createClientUser(a.manager, c3, { username: 'client_a3', password: PW, fullName: 'x' })).id, a.tenantId, c3);
    await sup.clientCreateTicket(u3, { subject: 'بدون پروژه', body: 'x' });
    expect((await unread(a.manager, 'TICKET_NEW')).length).toBe(1);
  });
  it('a project of another customer cannot be referenced', async () => {
    expect(await code(async () => await sup.clientCreateTicket(cA1, { subject: 'x', body: 'y', projectId: projA2 }))).toBe('INVALID');
    expect(await code(async () => await sup.clientCreateTicket(cA1, { subject: 'x', body: 'y', projectId: w.b.projectId }))).toBe('INVALID');
    expect(await code(async () => await sup.clientCreateTicket(cA1, { subject: '', body: 'y' }))).toBe('INVALID');
  });
  it('tickets are private to their customer and firm', async () => {
    expect(await code(async () => await sup.clientGetTicket(cA2, tid))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.clientGetTicket(cB1, tid))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.clientReply(cA2, tid, 'hi'))).toBe('NOT_FOUND');
    expect((await sup.clientListTickets(cA2)).map((t) => t.subject)).toEqual(['تیکت مشتری دوم']); // only its own
    expect((await sup.clientListTickets(cA1)).length).toBe(2);
  });
  it('staff visibility follows team membership', async () => {
    const { a, b } = w;
    expect((await sup.listTickets(a.manager)).length).toBe(4);
    expect((await sup.listTickets(a.sup)).map((t) => t.id)).toContain(tid);
    expect((await sup.listTickets(a.sup2)).map((t) => t.id)).not.toContain(tid);
    expect(await code(async () => await sup.getTicket(a.sup2, tid))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.staffReply(a.sup2, tid, 'x'))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.setTicketStatus(a.sup2, tid, 'CLOSED'))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.getTicket(b.manager, tid))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.getTicket(a.staff, tid))).toBe('FORBIDDEN');
    expect((await sup.listTickets(b.manager)).length).toBe(0);
  });
  it('internal notes are hidden from the customer; public replies notify the customer in-app', async () => {
    const { a } = w;
    await sup.staffReply(a.sup, tid, 'یادداشت داخلی محرمانه', true);
    expect((await unread(cA1, 'TICKET_REPLY')).length).toBe(0);
    await sup.staffReply(a.sup, tid, 'پاسخ رسمی موسسه');
    expect((await unread(cA1, 'TICKET_REPLY')).length).toBe(1);
    expect((await unread(cA2, 'TICKET_REPLY')).length).toBe(0);
    const view = await sup.clientGetTicket(cA1, tid);
    expect(view.messages.map((m) => m.body)).toEqual(['لطفاً راهنمایی کنید', 'پاسخ رسمی موسسه']);
    expect(JSON.stringify(view)).not.toContain('محرمانه');
    expect(view.ticket.status).toBe('IN_PROGRESS');
    expect((await sup.getTicket(a.sup, tid)).messages.length).toBe(3);
    await sup.setTicketStatus(a.sup, tid, 'CLOSED');
    await sup.clientReply(cA1, tid, 'یک سؤال دیگر');
    expect((await sup.clientGetTicket(cA1, tid)).ticket.status).toBe('OPEN'); // reopened by the customer
    expect(await code(async () => await sup.setTicketStatus(a.sup, tid, 'BOGUS'))).toBe('INVALID');
  });
  it('notifications are private and can be marked read', async () => {
    const n = (await unread(cA1, 'TICKET_REPLY'))[0];
    expect(await code(async () => await nt.markRead(cA2, n.id))).toBe('NOT_FOUND');
    const before = await nt.unreadCount(cA1);
    await nt.markRead(cA1, n.id);
    expect(await nt.unreadCount(cA1)).toBe(before - 1);
    await nt.markRead(cA1, null);
    expect(await nt.unreadCount(cA1)).toBe(0);
    void tidNoProject;
  });
});

describe('document requests and files', () => {
  let rid = '', fileId = '';
  it('staff creates a request (team rules apply); customer sees only own', async () => {
    const { a } = w;
    expect(await code(async () => await sup.createRequest(a.sup2, a.customerId, { title: 'x' }))).toBe('FORBIDDEN'); // other team's customer
    expect(await code(async () => await sup.createRequest(a.staff, a.customerId, { title: 'x' }))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.createRequest(w.b.manager, a.customerId, { title: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.createRequest(a.sup, a.customerId, { title: 'x', dueDate: '1403/13/45' }))).toBe('INVALID');
    rid = (await sup.createRequest(a.sup, a.customerId, { title: 'صورت‌حساب بانکی', description: 'سه ماهه‌ی اول', dueDate: '1403/02/20', projectId: a.projectId })).id;
    expect((await unread(cA1, 'REQUEST_NEW')).length).toBe(1);
    expect((await sup.clientListRequests(cA1)).map((r) => r.id)).toEqual([rid]);
    expect(await sup.clientListRequests(cA2)).toEqual([]);
    expect((await sup.listRequests(a.sup, a.customerId)).length).toBe(1);
    expect(await code(async () => await sup.listRequests(a.sup2, a.customerId))).toBe('FORBIDDEN');
  });
  it('customer uploads; supervisor is notified; file name is sanitised and stays inside the upload folder', async () => {
    const { a } = w;
    expect(await code(async () => await sup.clientUploadForRequest(cA2, rid, { name: 'a.pdf', bytes: Buffer.from('x') }))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.clientUploadForRequest(cA1, rid, { name: 'a.pdf', bytes: Buffer.alloc(0) }))).toBe('INVALID');
    expect(await code(async () => await sup.clientUploadForRequest(cA1, rid, { name: 'a.pdf', bytes: Buffer.alloc(11 * 1024 * 1024) }))).toBe('INVALID');
    await sup.clientUploadForRequest(cA1, rid, { name: '../../evil/../صورت.pdf', bytes: Buffer.from('%PDF-1.4 test') });
    const req = (await sup.clientListRequests(cA1))[0];
    expect(req.status).toBe('RECEIVED');
    expect(req.files[0].name).toBe('صورت.pdf');
    fileId = req.files[0].id;
    expect((await unread(a.sup, 'REQUEST_FILE')).length).toBe(1);
    expect((await unread(a.sup2, 'REQUEST_FILE')).length).toBe(0);
    const f = await sup.getClientFile(cA1, fileId);
    expect(f.path.includes('.tmp-uploads-portal')).toBe(true);
    expect(readFileSync(f.path, 'utf8')).toBe('%PDF-1.4 test');
  });
  it('file download is limited to the owning customer and the staff who may see that customer', async () => {
    const { a } = w;
    expect(await code(async () => await sup.getClientFile(cA2, fileId))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.getClientFile(cB1, fileId))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.getClientFile(w.b.manager, fileId))).toBe('NOT_FOUND');
    expect(await code(async () => await sup.getClientFile(a.sup2, fileId))).toBe('FORBIDDEN');
    expect(await code(async () => await sup.getClientFile(a.staff, fileId))).toBe('FORBIDDEN');
    expect(existsSync((await sup.getClientFile(a.sup, fileId)).path)).toBe(true);
    expect(existsSync((await sup.getClientFile(a.manager, fileId)).path)).toBe(true);
  });
  it('ticket attachments work for both sides; closed requests refuse uploads', async () => {
    const { a } = w;
    const t = (await sup.clientCreateTicket(cA1, { subject: 'پیوست', body: 'فایل' })).id;
    await sup.clientAddTicketFile(cA1, t, { name: 'x.xlsx', bytes: Buffer.from('1') });
    await sup.staffAddTicketFile(a.manager, t, { name: 'y.pdf', bytes: Buffer.from('2') });
    expect((await sup.clientGetTicket(cA1, t)).files.length).toBe(2);
    expect(await code(async () => await sup.clientAddTicketFile(cA2, t, { name: 'z.pdf', bytes: Buffer.from('3') }))).toBe('NOT_FOUND');
    await sup.setRequestStatus(a.sup, rid, 'CLOSED');
    expect(await code(async () => await sup.clientUploadForRequest(cA1, rid, { name: 'b.pdf', bytes: Buffer.from('1') }))).toBe('INVALID');
  });
});

describe('client user management', () => {
  it('only the firm manager manages customer users; they cannot be edited as staff', async () => {
    const { a } = w;
    expect(await code(async () => await portal.createClientUser(a.sup, a.customerId, { username: 'x_user', password: PW, fullName: 'x' }))).toBe('FORBIDDEN');
    expect(await code(async () => await portal.createClientUser(w.b.manager, a.customerId, { username: 'x_user', password: PW, fullName: 'x' }))).toBe('NOT_FOUND');
    expect(await code(async () => await portal.createClientUser(a.manager, a.customerId, { username: 'client_a1', password: PW, fullName: 'x' }))).toBe('CONFLICT');
    expect(await code(async () => await portal.createClientUser(a.manager, a.customerId, { username: 'x_user', password: '123', fullName: 'x' }))).toBe('INVALID');
    expect(await code(async () => await portal.createClientUser(a.manager, a.customerId, { username: 'x_user', password: PW, fullName: 'x', email: 'bad' }))).toBe('INVALID');
    expect(await code(async () => await admin.updateUser(a.manager, cA1.userId, { role: 'STAFF' }))).toBe('INVALID'); // cannot turn a customer into staff
    expect((await admin.listUsers(a.manager)).some((u) => u.role === 'CLIENT')).toBe(false);
    expect((await portal.listClientUsers(a.manager, a.customerId)).map((u) => u.username)).toEqual(['client_a1']);
    expect(await code(async () => await portal.listClientUsers(a.sup, a.customerId))).toBe('FORBIDDEN');
  });
  it('manager can reset a customer password; others and other firms cannot; only customer users are affected', async () => {
    const { a, b } = w;
    expect(await code(async () => await portal.resetClientPassword(a.sup, cA1.userId, 'NewPass#2026'))).toBe('FORBIDDEN');
    expect(await code(async () => await portal.resetClientPassword(b.manager, cA1.userId, 'NewPass#2026'))).toBe('NOT_FOUND');
    expect(await code(async () => await portal.resetClientPassword(a.manager, a.sup.userId, 'NewPass#2026'))).toBe('NOT_FOUND'); // not a customer user
    expect(await code(async () => await portal.resetClientPassword(a.manager, cA1.userId, 'short'))).toBe('INVALID');
    await portal.resetClientPassword(a.manager, cA1.userId, 'NewPass#2026');
    expect(await admin.authenticate(w.db, 'client_a1', PW)).toBeNull();
    expect((await admin.authenticate(w.db, 'client_a1', 'NewPass#2026'))?.role).toBe('CLIENT');
    await portal.resetClientPassword(a.manager, cA1.userId, PW);
  });
  it('login works for customers, and a deactivated customer cannot log in', async () => {
    const u = (await admin.authenticate(w.db, 'client_a2', PW))!;
    expect(u.role).toBe('CLIENT'); expect(u.customerId).toBe(custA2);
    await portal.setClientActive(w.a.manager, cA2.userId, false);
    expect(await admin.authenticate(w.db, 'client_a2', PW)).toBeNull();
    await portal.setClientActive(w.a.manager, cA2.userId, true);
    expect(await code(async () => await portal.setClientActive(w.b.manager, cA2.userId, false))).toBe('NOT_FOUND');
  });
});

describe('e-mail to the project team supervisor (real SMTP conversation with a local test server)', () => {
  const inbox: { to: string[]; raw: string }[] = [];
  let server: SMTPServer; let port = 0;
  beforeAll(async () => {
    server = new SMTPServer({
      authOptional: true, disabledCommands: ['STARTTLS'], allowInsecureAuth: true, logger: false,
      // the server really checks the credentials, so this also proves the encrypted password round-trips correctly
      onAuth(auth, _s, cb) { if (auth.username === 'mailer' && auth.password === 'S3cret-Pass-Word') cb(null, { user: 'mailer' }); else cb(new Error('Invalid credentials')); },
      onData(stream, session, cb) { const chunks: Buffer[] = []; stream.on('data', (c) => chunks.push(c)); stream.on('end', () => { inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw: Buffer.concat(chunks).toString('utf8') }); cb(); }); },
    });
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', res));
    port = (server.server.address() as { port: number }).port;
  });
  afterAll(() => new Promise<void>((res) => server.close(() => res())));

  it('settings: only the manager; password is stored encrypted and never shown', async () => {
    const { a } = w;
    expect(await code(async () => await setSmtp(a.sup, { host: '127.0.0.1', port, secure: false, from: 'crm@firm.test' }))).toBe('FORBIDDEN');
    expect(await code(async () => await setSmtp(a.manager, { host: '127.0.0.1', port: 99999, secure: false, from: 'crm@firm.test' }))).toBe('INVALID');
    expect(await code(async () => await setSmtp(a.manager, { host: '127.0.0.1', port, secure: false, from: 'not-an-email' }))).toBe('INVALID');
    await setSmtp(a.manager, { host: '127.0.0.1', port, secure: false, user: 'mailer', password: 'S3cret-Pass-Word', from: 'crm@firm.test' });
    const raw = (await w.db.select({ j: schema.tenants.smtpJson }).from(schema.tenants).where(eq(schema.tenants.id, a.tenantId)))[0]!.j;
    expect(raw).not.toContain('S3cret-Pass-Word');
    expect(JSON.stringify(await getSmtpPublic(a.manager))).not.toContain('S3cret'); expect((await getSmtpPublic(a.manager)).hasPassword).toBe(true);
    await setSmtp(a.manager, { host: '127.0.0.1', port, secure: false, user: 'mailer', from: 'crm@firm.test' }); // blank password keeps the old one
    expect((await getSmtpPublic(a.manager)).hasPassword).toBe(true);
    await admin.updateUser(a.manager, a.sup.userId, { email: 'supervisor@firm.test' });
    expect(await code(async () => await admin.updateUser(a.manager, a.sup.userId, { email: 'nope' }))).toBe('INVALID');
  });

  it('a customer ticket is e-mailed to the team supervisor (and only to that person)', async () => {
    const { a } = w;
    inbox.length = 0;
    await admin.updateUser(a.manager, a.sup2.userId, { email: 'other-supervisor@firm.test' });
    await sup.clientCreateTicket(cA1, { subject: 'اظهارنامه ارزش افزوده', body: 'متن تیکت برای ایمیل', projectId: a.projectId });
    const r = await flushOutbox(w.db, a.tenantId);
    expect(r.sent).toBe(1);
    expect(inbox.length).toBe(1);
    expect(inbox[0].to).toEqual(['supervisor@firm.test']);
    const mail = await simpleParser(inbox[0].raw);
    expect(mail.subject).toContain('اظهارنامه ارزش افزوده');
    expect(mail.text).toContain('متن تیکت برای ایمیل');
    expect(mail.text).toContain('/tickets/');
    expect(mail.from?.value[0].address).toBe('crm@firm.test');
    expect((await flushOutbox(w.db, a.tenantId)).sent).toBe(0); // not sent twice
    const row = (await w.db.select().from(schema.notifications).where(eq(schema.notifications.emailTo, 'supervisor@firm.test'))).pop()!;
    expect(row.emailStatus).toBe('SENT');
  });

  it('customer uploads mail the supervisor; staff replies/requests mail the customer only when the customer has an address; internal notes never mail', async () => {
    const { a } = w;
    inbox.length = 0;
    const rq = (await sup.createRequest(a.sup, a.customerId, { title: 'مدارک بیمه', projectId: a.projectId })).id;
    await sup.clientUploadForRequest(cA1, rq, { name: 'b.pdf', bytes: Buffer.from('1') });
    const tid = (await sup.listTickets(a.sup))[0].id;
    await sup.staffReply(a.sup, tid, 'پاسخ');
    await sup.staffReply(a.sup, tid, 'یادداشت داخلی محرمانه', true);
    await flushOutbox(w.db, a.tenantId);
    const mine = await w.db.select().from(schema.notifications).where(eq(schema.notifications.userId, cA1.userId));
    const hasMail = !!(await w.db.select().from(schema.users).where(eq(schema.users.id, cA1.userId)))[0]?.email;
    if (hasMail) {
      expect(mine.filter((n) => n.emailStatus === 'SENT').length).toBe(2); // request + reply
      const toClient = inbox.filter((m) => m.to[0] !== 'supervisor@firm.test');
      expect(toClient.length).toBe(2);
      expect(toClient.every((m) => !m.raw.includes('محرمانه'))).toBe(true);
    } else expect(mine.every((n) => n.emailStatus === 'SKIPPED')).toBe(true);
    expect(inbox.some((m) => m.to[0] === 'supervisor@firm.test')).toBe(true);
  });

  it('a firm without mail settings or a user without an address is skipped, not failed', async () => {
    const { b } = w;
    await sup.clientCreateTicket(cB1, { subject: 'تیکت بدون ایمیل', body: 'x', projectId: b.projectId });
    await flushOutbox(w.db, b.tenantId);
    const rows = (await w.db.select().from(schema.notifications).where(eq(schema.notifications.tenantId, b.tenantId))).filter((n) => n.kind === 'TICKET_NEW');
    expect(rows.length).toBe(1);
    expect(rows[0].emailStatus).toBe('SKIPPED');
    // firm A supervisor without an address
    const { a } = w;
    await admin.updateUser(a.manager, a.sup.userId, { email: '' });
    await sup.clientCreateTicket(cA1, { subject: 'بدون آدرس', body: 'x', projectId: a.projectId });
    const last = (await w.db.select().from(schema.notifications).where(eq(schema.notifications.userId, a.sup.userId))).filter((n) => n.subject.includes('بدون آدرس'))[0];
    expect(last.emailStatus).toBe('SKIPPED');
    await admin.updateUser(a.manager, a.sup.userId, { email: 'supervisor@firm.test' });
  });

  it('a mail failure never breaks the action; it is retried and finally marked FAILED, without leaking the password', async () => {
    const { a } = w;
    await setSmtp(a.manager, { host: '127.0.0.1', port: 1, secure: false, user: 'mailer', password: 'LEAK-ME-NOT', from: 'crm@firm.test' }); // nothing listens on port 1
    const id = (await sup.clientCreateTicket(cA1, { subject: 'ارسال ناموفق', body: 'x', projectId: a.projectId })).id;
    expect(id).toBeTruthy();
    const find = async () => (await w.db.select().from(schema.notifications).where(eq(schema.notifications.emailTo, 'supervisor@firm.test'))).find((n) => n.subject.includes('ارسال ناموفق'))!;
    expect((await find()).emailStatus).toBe('PENDING');
    await flushOutbox(w.db, a.tenantId);
    expect((await find()).emailAttempts).toBe(1); expect((await find()).emailStatus).toBe('PENDING'); expect((await find()).emailError).toBeTruthy();
    for (let i = 1; i < MAX_MAIL_ATTEMPTS; i++) await flushOutbox(w.db, a.tenantId);
    expect((await find()).emailStatus).toBe('FAILED'); expect((await find()).emailAttempts).toBe(MAX_MAIL_ATTEMPTS);
    expect((await find()).emailError).not.toContain('LEAK-ME-NOT');
    // after fixing the settings, new mails flow again
    await setSmtp(a.manager, { host: '127.0.0.1', port, secure: false, user: 'mailer', password: 'S3cret-Pass-Word', from: 'crm@firm.test' });
    inbox.length = 0;
    await sup.clientCreateTicket(cA1, { subject: 'پس از اصلاح', body: 'x', projectId: a.projectId });
    expect((await flushOutbox(w.db, a.tenantId)).sent).toBe(1);
  }, 120000);
});

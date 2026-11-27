import { and, eq } from 'drizzle-orm';
import { schema } from '@/db';
import { type Ctx, cached, pmap, need, notFound, one, tenantOf, todayOf } from './core';
import { listCustomers, listProjects } from './crm';
import { listTeams } from './admin';
import { listRequestsForReport, listTickets } from './support';
import { projectDashboardsBulk } from './execution';
import { DOSSIER_LABELS } from '../labels';
import { MISMATCH_LABELS, STATUS_LABELS, QC_LABELS } from '../rules/constants';
import { registerSummary } from '../engine/register';

const { users } = schema;
void and; void eq; void one;

export type ColKind = 'text' | 'num' | 'pct';
export interface ReportColumn { key: string; label: string; kind: ColKind }
export interface ReportTable {
  key: string; title: string; description: string; today: string;
  filters: { year: number | null; teamId: string | null; customerId: string | null };
  columns: ReportColumn[]; rows: Record<string, string | number | null>[]; totals?: Record<string, string | number | null>;
}

export interface ReportMeta { key: string; title: string; description: string; group: string }
/** The catalogue (also drives the index page). Every report is computed from live data, restricted to what the viewer may see. */
export const REPORTS: ReportMeta[] = [
  { key: 'projects', group: 'پروژه‌ها', title: 'پیشرفت پروژه‌ها', description: 'پیشرفت فیزیکی، وزنی و تأییدشده، عقب‌افتاده‌ها و بحرانی‌ها به‌تفکیک پروژه' },
  { key: 'teams', group: 'پروژه‌ها', title: 'عملکرد تیم‌ها', description: 'جمع پروژه‌ها، آیتم‌ها، انجام‌شده، عقب‌افتاده و در انتظار تأیید هر تیم' },
  { key: 'staff', group: 'کارکنان', title: 'عملکرد کارکنان', description: 'بار کاری و درصد انجام هر مجری در همه‌ی پروژه‌ها' },
  { key: 'overdue', group: 'پیگیری', title: 'آیتم‌های عقب‌افتاده و بحرانی', description: 'فهرست فعالیت‌های دارای تأخیر یا وضعیت بحرانی، با مجری و روز تأخیر' },
  { key: 'approvals', group: 'پیگیری', title: 'تأییدهای در انتظار', description: 'آیتم‌های انجام‌شده که منتظر تأیید سرپرست یا مدیر هستند' },
  { key: 'mismatch', group: 'کنترل کیفیت', title: 'مغایرت‌ها و اقدامات اصلاحی', description: 'آیتم‌های دارای مغایرت یا نیازمند مدرک، همراه با اقدام اصلاحی' },
  { key: 'risk', group: 'کنترل کیفیت', title: 'ریسک و یافته‌های حسابرسی', description: 'ریسک و یافته‌ی بحرانی، یافته‌ی باز، اقدام معوق و اقدامات تکمیل‌شده به‌تفکیک پروژه' },
  { key: 'customers', group: 'مشتریان', title: 'وضعیت مشتریان', description: 'پروژه‌ها، پیشرفت، عقب‌افتاده‌ها، تیکت‌های باز و درخواست‌های مدرک هر مشتری' },
  { key: 'support', group: 'مشتریان', title: 'تیکت‌ها و درخواست مدرک', description: 'تیکت‌های باز و درخواست‌های مدرک بدون پاسخ، با مدت انتظار' },
];

const ZERO = { total: 0, done: 0, overdue: 0, waiting: 0 };
const ratio = (a: number, b: number) => (b ? a / b : null);

/** Whole days between two Jalali date strings is not needed: ticket age uses the Gregorian timestamps. */
const daysSince = (d: Date, now = Date.now()) => Math.max(0, Math.floor((now - d.getTime()) / 86400000));

type Cache = Map<string, Promise<unknown>>;
async function buildReportRaw(ctx: Ctx, key: string, f: { year?: number | null; teamId?: string | null; customerId?: string | null } = {}, cache: Cache = new Map()): Promise<ReportTable> {
  const memo = <T,>(k: string, fn: () => Promise<T>): Promise<T> => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k) as Promise<T>; };
  need(ctx, 'dashboard.view');
  const meta = REPORTS.find((r) => r.key === key);
  if (!meta) throw notFound('گزارش پیدا نشد');
  const t = tenantOf(ctx);
  const filters = { year: f.year ?? null, teamId: f.teamId ?? null, customerId: f.customerId ?? null };
  const today = todayOf(ctx);
  const names = await memo('names', async () => new Map((await ctx.db.select({ id: users.id, n: users.fullName }).from(users).where(eq(users.tenantId, t))).map((u) => [u.id, u.n])));
  const projs = (await memo('projects', () => listProjects(ctx))).filter((p) => (!filters.year || p.year === filters.year) && (!filters.teamId || p.teamId === filters.teamId) && (!filters.customerId || p.customerId === filters.customerId));
  const data = await memo(`data:${filters.year}:${filters.teamId}:${filters.customerId}`, () => projectDashboardsBulk(ctx, projs));
  const out = (columns: ReportColumn[], rows: ReportTable['rows'], totals?: ReportTable['totals']): ReportTable => ({ key, title: meta.title, description: meta.description, today, filters, columns, rows, totals });
  const C = (k: string, label: string, kind: ColKind = 'text'): ReportColumn => ({ key: k, label, kind });
  const live = (d: (typeof data)[number]) => d.d.items.filter((i) => i.published && i.finalStatus !== 'OUT_OF_CONTRACT');

  if (key === 'projects') {
    const rows = data.map(({ p, d }) => ({
      customer: p.customerName, dossier: DOSSIER_LABELS[p.dossierType], project: p.title, year: p.year, team: p.teamName ?? '—',
      total: d.dashboard.total, done: d.dashboard.done, physical: d.dashboard.physical, weighted: d.dashboard.weighted, approved: d.dashboard.approvedProgress,
      overdue: d.dashboard.overdue, critical: d.dashboard.critical, needsDocs: d.dashboard.needsDocs, waiting: d.dashboard.waitingSupervisor + d.dashboard.waitingManager, draft: d.dashboard.draft,
    }));
    const sum = (k: 'total' | 'done' | 'overdue' | 'critical' | 'needsDocs' | 'waiting' | 'draft') => rows.reduce((n, r) => n + Number(r[k]), 0);
    return out([C('customer', 'مشتری'), C('dossier', 'پرونده'), C('project', 'پروژه'), C('year', 'سال'), C('team', 'تیم'), C('total', 'کل آیتم', 'num'), C('done', 'انجام‌شده', 'num'),
      C('physical', 'پیشرفت فیزیکی', 'pct'), C('weighted', 'پیشرفت وزنی', 'pct'), C('approved', 'پیشرفت تأییدشده', 'pct'), C('overdue', 'عقب‌افتاده', 'num'), C('critical', 'بحرانی', 'num'),
      C('needsDocs', 'نیازمند مدرک', 'num'), C('waiting', 'در انتظار تأیید', 'num'), C('draft', 'پیش‌نویس', 'num')], rows,
      { customer: 'جمع', total: sum('total'), done: sum('done'), physical: ratio(sum('done'), sum('total')), overdue: sum('overdue'), critical: sum('critical'), needsDocs: sum('needsDocs'), waiting: sum('waiting'), draft: sum('draft') });
  }

  if (key === 'teams') {
    const by = new Map<string, { team: string; projects: number; total: number; done: number; overdue: number; critical: number; waiting: number }>();
    for (const { p, d } of data) {
      const k = p.teamId ?? '-'; const x = by.get(k) ?? { team: p.teamName ?? 'بدون تیم', projects: 0, total: 0, done: 0, overdue: 0, critical: 0, waiting: 0 };
      x.projects++; x.total += d.dashboard.total; x.done += d.dashboard.done; x.overdue += d.dashboard.overdue; x.critical += d.dashboard.critical;
      x.waiting += d.dashboard.waitingSupervisor + d.dashboard.waitingManager; by.set(k, x);
    }
    const rows = [...by.values()].map((x) => ({ ...x, progress: ratio(x.done, x.total) }));
    const s = (k: 'projects' | 'total' | 'done' | 'overdue' | 'critical' | 'waiting') => rows.reduce((n, r) => n + r[k], 0);
    return out([C('team', 'تیم'), C('projects', 'پروژه', 'num'), C('total', 'کل آیتم', 'num'), C('done', 'انجام‌شده', 'num'), C('progress', 'پیشرفت', 'pct'), C('overdue', 'عقب‌افتاده', 'num'), C('critical', 'بحرانی', 'num'), C('waiting', 'در انتظار تأیید', 'num')],
      rows, { team: 'جمع', projects: s('projects'), total: s('total'), done: s('done'), progress: ratio(s('done'), s('total')), overdue: s('overdue'), critical: s('critical'), waiting: s('waiting') });
  }

  if (key === 'staff') {
    const by = new Map<string, { name: string; projects: Set<string> } & typeof ZERO>();
    for (const x of data) for (const i of live(x)) {
      const k = i.assigneeId ?? '-'; const r = by.get(k) ?? { name: i.assigneeId ? names.get(i.assigneeId) ?? '—' : 'بدون مجری', projects: new Set<string>(), ...ZERO };
      r.projects.add(x.p.id); r.total++;
      if (i.status === 'DONE') r.done++;
      if (i.finalStatus === 'OVERDUE' || i.finalStatus === 'CRITICAL') r.overdue++;
      if (i.qc === 'WAITING_SUPERVISOR' || i.qc === 'WAITING_MANAGER') r.waiting++;
      by.set(k, r);
    }
    const rows = [...by.values()].map((r) => ({ name: r.name, projects: r.projects.size, total: r.total, done: r.done, progress: ratio(r.done, r.total), overdue: r.overdue, waiting: r.waiting }))
      .sort((a, b) => b.total - a.total);
    const s = (k: 'total' | 'done' | 'overdue' | 'waiting') => rows.reduce((n, r) => n + r[k], 0);
    return out([C('name', 'مجری'), C('projects', 'پروژه', 'num'), C('total', 'آیتم‌های محول', 'num'), C('done', 'انجام‌شده', 'num'), C('progress', 'درصد انجام', 'pct'), C('overdue', 'عقب‌افتاده/بحرانی', 'num'), C('waiting', 'در انتظار تأیید', 'num')],
      rows, { name: 'جمع', total: s('total'), done: s('done'), progress: ratio(s('done'), s('total')), overdue: s('overdue'), waiting: s('waiting') });
  }

  if (key === 'overdue') {
    const rows = data.flatMap((x) => live(x).filter((i) => i.finalStatus === 'OVERDUE' || i.finalStatus === 'CRITICAL').map((i) => ({
      customer: x.p.customerName, project: x.p.title, item: i.title, assignee: i.assigneeId ? names.get(i.assigneeId) ?? '—' : 'بدون مجری',
      planned: i.plannedDate ?? '—', late: i.lateDays ?? 0, status: i.finalStatus ? STATUS_LABELS[i.finalStatus] : '—',
    }))).sort((a, b) => Number(b.late) - Number(a.late));
    return out([C('customer', 'مشتری'), C('project', 'پروژه'), C('item', 'فعالیت'), C('assignee', 'مجری'), C('planned', 'تاریخ برنامه'), C('late', 'روز تأخیر', 'num'), C('status', 'وضعیت')], rows);
  }

  if (key === 'approvals') {
    const rows = data.flatMap((x) => live(x).filter((i) => i.qc === 'WAITING_SUPERVISOR' || i.qc === 'WAITING_MANAGER').map((i) => ({
      customer: x.p.customerName, project: x.p.title, item: i.title, assignee: i.assigneeId ? names.get(i.assigneeId) ?? '—' : '—',
      done: i.doneDate ?? '—', level: i.controlLevel, waiting: i.qc ? QC_LABELS[i.qc] : '—',
    })));
    return out([C('customer', 'مشتری'), C('project', 'پروژه'), C('item', 'فعالیت'), C('assignee', 'مجری'), C('done', 'تاریخ انجام'), C('level', 'سطح کنترل', 'num'), C('waiting', 'منتظر')], rows);
  }

  if (key === 'mismatch') {
    const rows = data.flatMap((x) => live(x).filter((i) => i.mismatch !== 'NONE' || i.finalStatus === 'NEEDS_DOCS' || !!i.correctiveAction).map((i) => ({
      customer: x.p.customerName, project: x.p.title, item: i.title, mismatch: MISMATCH_LABELS[i.mismatch], amount: i.amountRial,
      status: i.finalStatus ? STATUS_LABELS[i.finalStatus] : '—', action: i.correctiveAction ?? '', assignee: i.assigneeId ? names.get(i.assigneeId) ?? '—' : '—',
    }))).sort((a, b) => Number(b.amount ?? 0) - Number(a.amount ?? 0));
    const total = rows.reduce((n, r) => n + Number(r.amount ?? 0), 0);
    return out([C('customer', 'مشتری'), C('project', 'پروژه'), C('item', 'فعالیت'), C('mismatch', 'مغایرت'), C('amount', 'مبلغ مرتبط (ریال)', 'num'), C('status', 'وضعیت'), C('action', 'اقدام اصلاحی'), C('assignee', 'مجری')], rows,
      { customer: 'جمع', amount: total });
  }

  if (key === 'risk') {
    const rows = data.map(({ p, d }) => ({ d, p, s: registerSummary(d.items.map((i) => i.extra)) })).filter((x) => x.s.risks + x.s.findings + x.s.actions > 0)
      .map(({ p, s }) => ({ customer: p.customerName, project: p.title, risks: s.risks, criticalRisks: s.criticalRisks, findings: s.findings, criticalFindings: s.criticalFindings, openFindings: s.openFindings, actions: s.actions, overdueActions: s.overdueActions, donePct: s.actionsDonePct === null ? null : s.actionsDonePct / 100 }));
    const s = (k: 'risks' | 'criticalRisks' | 'findings' | 'criticalFindings' | 'openFindings' | 'actions' | 'overdueActions') => rows.reduce((n, r) => n + r[k], 0);
    return out([C('customer', 'مشتری'), C('project', 'پروژه'), C('risks', 'ریسک ثبت‌شده', 'num'), C('criticalRisks', 'ریسک بحرانی', 'num'), C('findings', 'یافته', 'num'), C('criticalFindings', 'یافته بحرانی', 'num'),
      C('openFindings', 'یافته باز', 'num'), C('actions', 'اقدام اصلاحی', 'num'), C('overdueActions', 'اقدام معوق', 'num'), C('donePct', 'اقدامات تکمیل‌شده', 'pct')], rows,
      { customer: 'جمع', risks: s('risks'), criticalRisks: s('criticalRisks'), findings: s('findings'), criticalFindings: s('criticalFindings'), openFindings: s('openFindings'), actions: s('actions'), overdueActions: s('overdueActions') });
  }

  // support-related data (staff ticket/request views are already restricted to what the viewer may see)
  const custs = await memo('customers', () => listCustomers(ctx));
  const customerIds = new Set(custs.map((c) => c.id));
  const tickets = (await memo('tickets', () => listTickets(ctx))).filter((x) => (!filters.customerId || x.customerId === filters.customerId) && customerIds.has(x.customerId));
  const reqs = (await memo('requests', () => listRequestsForReport(ctx))).filter((r) => customerIds.has(r.customerId) && (!filters.customerId || r.customerId === filters.customerId));
  const cname = new Map(custs.map((c) => [c.id, c.name]));

  if (key === 'support') {
    const now = Date.now();
    const rows = [
      ...tickets.filter((x) => x.status !== 'CLOSED').map((x) => ({ type: 'تیکت', customer: x.customerName, title: x.subject, status: x.status === 'OPEN' ? 'باز (بدون پاسخ)' : 'در حال بررسی', due: '—', age: daysSince(x.updatedAt, now) })),
      ...reqs.filter((r) => r.status === 'OPEN').map((r) => ({ type: 'درخواست مدرک', customer: cname.get(r.customerId) ?? '—', title: r.title, status: 'منتظر ارسال مشتری', due: r.dueDate ?? '—', age: daysSince(r.createdAt, now) })),
    ].sort((a, b) => b.age - a.age);
    return out([C('type', 'نوع'), C('customer', 'مشتری'), C('title', 'موضوع'), C('status', 'وضعیت'), C('due', 'مهلت'), C('age', 'روز انتظار', 'num')], rows);
  }

  // customers
  const byCust = new Map<string, { customer: string; projects: number; total: number; done: number; overdue: number }>();
  for (const x of data) {
    const r = byCust.get(x.p.customerId) ?? { customer: x.p.customerName, projects: 0, total: 0, done: 0, overdue: 0 };
    r.projects++; r.total += x.d.dashboard.total; r.done += x.d.dashboard.done; r.overdue += x.d.dashboard.overdue; byCust.set(x.p.customerId, r);
  }
  const rows = [...byCust.entries()].map(([id, r]) => ({
    ...r, progress: ratio(r.done, r.total), openTickets: tickets.filter((x) => x.customerId === id && x.status !== 'CLOSED').length, openRequests: reqs.filter((q) => q.customerId === id && q.status === 'OPEN').length,
  })).sort((a, b) => b.overdue - a.overdue || a.customer.localeCompare(b.customer, 'fa'));
  const s = (k: 'projects' | 'total' | 'done' | 'overdue' | 'openTickets' | 'openRequests') => rows.reduce((n, r) => n + r[k], 0);
  return out([C('customer', 'مشتری'), C('projects', 'پروژه', 'num'), C('total', 'کل آیتم', 'num'), C('done', 'انجام‌شده', 'num'), C('progress', 'پیشرفت', 'pct'), C('overdue', 'عقب‌افتاده', 'num'), C('openTickets', 'تیکت باز', 'num'), C('openRequests', 'درخواست مدرک باز', 'num')],
    rows, { customer: 'جمع', projects: s('projects'), total: s('total'), done: s('done'), progress: ratio(s('done'), s('total')), overdue: s('overdue'), openTickets: s('openTickets'), openRequests: s('openRequests') });
}

export async function reportFilterOptions(ctx: Ctx) {
  need(ctx, 'dashboard.view');
  const ps = await listProjects(ctx);
  return {
    years: [...new Set(ps.map((p) => p.year))].sort((a, b) => b - a),
    teams: (await listTeams(ctx)).map((t) => ({ id: t.id, name: t.name })).filter((t) => ps.some((p) => p.teamId === t.id)),
    customers: [...new Map(ps.map((p) => [p.customerId, p.customerName])).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'fa')),
  };
}

/** داده‌ی داشبورد مدیریتی (مدیر موسسه/سرپرست): خلاصه‌ی گزارش‌های زنده؛ فقط آنچه کاربر اجازه‌ی دیدنش را دارد. */
async function managerDashboardRaw(ctx: Ctx) {
  need(ctx, 'dashboard.view');
  const num = (v: unknown) => Number(v ?? 0);
  const cache: Cache = new Map();   // داده‌ی مشترک فقط یک‌بار خوانده می‌شود
  const projects = await buildReport(ctx, 'projects', {}, cache);
  const teams = await buildReport(ctx, 'teams', {}, cache);
  const staff = await buildReport(ctx, 'staff', {}, cache);
  const overdue = await buildReport(ctx, 'overdue', {}, cache);
  const approvals = await buildReport(ctx, 'approvals', {}, cache);
  const support = await buildReport(ctx, 'support', {}, cache);
  const tot = projects.totals ?? {};
  return {
    today: projects.today,
    kpi: {
      projects: projects.rows.length, items: num(tot.total), done: num(tot.done), progress: num(tot.physical),
      overdue: num(tot.overdue), critical: num(tot.critical), waiting: num(tot.waiting), needsDocs: num(tot.needsDocs),
      openSupport: support.rows.length,
    },
    projects: projects.rows.map((r) => ({ project: String(r.project), customer: String(r.customer), team: String(r.team), physical: r.physical === null ? 0 : num(r.physical), approved: r.approved === null ? 0 : num(r.approved), overdue: num(r.overdue), waiting: num(r.waiting) }))
      .sort((a, b) => b.overdue - a.overdue || a.physical - b.physical).slice(0, 6),
    teams: teams.rows.map((r) => ({ team: String(r.team), progress: r.progress === null ? 0 : num(r.progress), overdue: num(r.overdue), waiting: num(r.waiting), projects: num(r.projects) })),
    staff: staff.rows.map((r) => ({ name: String(r.name), total: num(r.total), done: num(r.done), overdue: num(r.overdue) })).slice(0, 8),
    overdueItems: overdue.rows.slice(0, 6).map((r) => ({ item: String(r.item), customer: String(r.customer), assignee: String(r.assignee), late: num(r.late), status: String(r.status) })),
    approvalItems: approvals.rows.slice(0, 6).map((r) => ({ item: String(r.item), customer: String(r.customer), waiting: String(r.waiting) })),
    support: support.rows.slice(0, 5).map((r) => ({ type: String(r.type), customer: String(r.customer), title: String(r.title), age: num(r.age) })),
  };
}

/** سربرگ استاندارد گزارش: نام موسسه، تهیه‌کننده و متن فیلترهای اعمال‌شده. */
export async function reportHeader(ctx: Ctx, f: { year?: number | null; teamId?: string | null; customerId?: string | null }) {
  need(ctx, 'dashboard.view');
  const t = tenantOf(ctx); const o = await reportFilterOptions(ctx);
  const firm = (await ctx.db.select({ n: schema.tenants.name }).from(schema.tenants).where(eq(schema.tenants.id, t)))[0]?.n ?? '';
  const preparedBy = (await ctx.db.select({ n: schema.users.fullName }).from(schema.users).where(and(eq(schema.users.id, ctx.userId), eq(schema.users.tenantId, t))))[0]?.n ?? '';
  const parts = [f.year ? `سال ${f.year}` : '', f.teamId ? `تیم ${o.teams.find((x) => x.id === f.teamId)?.name ?? ''}` : '', f.customerId ? `مشتری ${o.customers.find((x) => x.id === f.customerId)?.name ?? ''}` : ''].filter(Boolean);
  return { firm, preparedBy, filterText: parts.length ? parts.join(' — ') : 'بدون فیلتر (همه‌ی داده‌ها)' };
}

/** خلاصه‌ی مدیریتی خودکار: کارت‌های شاخص از ردیف جمع و یک جمله‌ی توضیحی. */
export function reportSummary(r: ReportTable) {
  const first = r.columns[0]?.key;
  const cards = r.totals ? r.columns.filter((c) => c.key !== first && c.kind !== 'text' && r.totals![c.key] !== undefined && r.totals![c.key] !== null).slice(0, 4).map((c) => ({ label: c.label, kind: c.kind, value: r.totals![c.key] as number })) : [];
  return { count: r.rows.length, cards };
}

const who = (ctx: Ctx) => `${ctx.tenantId}|${ctx.userId}|${ctx.role}|${ctx.today ?? ''}`;
export function buildReport(ctx: Ctx, key: string, f: { year?: number | null; teamId?: string | null; customerId?: string | null } = {}, cache?: Cache): Promise<ReportTable> {
  if (cache) return buildReportRaw(ctx, key, f, cache);   // داخل داشبورد: خودش کش دارد
  return cached(`r|${who(ctx)}|${key}|${f.year ?? ''}|${f.teamId ?? ''}|${f.customerId ?? ''}`, () => buildReportRaw(ctx, key, f));
}
export function managerDashboard(ctx: Ctx) { return cached(`d|${who(ctx)}`, () => managerDashboardRaw(ctx)); }

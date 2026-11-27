// Role → action matrix. This module is the single source of truth; the server data layer calls it on EVERY operation
// (the UI only hides buttons). PLATFORM_ADMIN manages firms and nothing inside them.
export type Role = 'PLATFORM_ADMIN' | 'FIRM_MANAGER' | 'SUPERVISOR' | 'STAFF' | 'CLIENT';

export const ACTIONS = [
  'tenant.manage', 'user.manage', 'team.manage',
  'customer.read', 'customer.write', 'customer.note',
  'dossier.write', 'project.read', 'project.write',
  'template.read', 'template.save', 'template.manage', 'template.request',
  'checklist.build', 'checklist.publish', 'checklist.export',
  'item.execute', 'item.approve.supervisor', 'item.approve.manager',
  'evidence.upload', 'dashboard.view', 'inbox.view',
  'ticket.manage', 'notification.view', 'email.settings', 'portal.use', 'finance.manage',
  'fs.view', 'fs.upload', 'fs.remark', 'fs.manage', 'invoice.manage', 'report.project', 'meeting.write',
  'time.log', 'time.manage', 'time.rates', 'sign.request', 'quality.declare', 'quality.manage',
] as const;
export type Action = (typeof ACTIONS)[number];

const M: Record<Role, readonly Action[]> = {
  PLATFORM_ADMIN: ['tenant.manage', 'user.manage'], // only to create a firm's first manager
  FIRM_MANAGER: [
    'user.manage', 'team.manage', 'customer.read', 'customer.write', 'customer.note', 'dossier.write', 'project.read', 'project.write',
    'template.read', 'template.save', 'template.manage', 'checklist.build', 'checklist.publish', 'checklist.export', 'item.execute',
    'item.approve.supervisor', 'item.approve.manager', 'evidence.upload', 'dashboard.view', 'inbox.view',
    'ticket.manage', 'notification.view', 'email.settings', 'finance.manage', 'fs.view', 'fs.upload', 'fs.remark', 'fs.manage', 'invoice.manage',
    'report.project', 'meeting.write', 'time.log', 'time.manage', 'time.rates', 'sign.request', 'quality.declare', 'quality.manage',
  ],
  SUPERVISOR: [
    'customer.read', 'customer.note', 'project.read', 'template.read', 'template.save', 'template.request', 'checklist.build', 'checklist.publish',
    'checklist.export', 'item.execute', 'item.approve.supervisor', 'evidence.upload', 'dashboard.view', 'inbox.view',
    'ticket.manage', 'notification.view', 'fs.view', 'fs.upload', 'fs.remark', 'fs.manage', 'report.project', 'meeting.write', 'time.log', 'time.manage', 'sign.request', 'quality.declare',
  ],
  STAFF: ['project.read', 'item.execute', 'evidence.upload', 'inbox.view', 'notification.view', 'fs.view', 'fs.upload', 'fs.remark', 'time.log', 'quality.declare'],
  // customers use the portal DAL only; they have no access to any firm-internal action
  CLIENT: ['portal.use', 'notification.view'],
};

export function can(role: Role, action: Action): boolean {
  return M[role]?.includes(action) ?? false;
}

export interface Membership { teamId: string; userId: string; isSupervisor: boolean }

export const isMember = (m: Membership[], userId: string, teamId: string | null) =>
  teamId !== null && m.some((x) => x.userId === userId && x.teamId === teamId);

export const isTeamSupervisor = (m: Membership[], userId: string, teamId: string | null) =>
  teamId !== null && m.some((x) => x.userId === userId && x.teamId === teamId && x.isSupervisor);

/** Who may build/edit/publish the checklist of a project: the firm manager, or the supervisor of the project's team. */
export function canBuildChecklist(actor: { userId: string; role: Role }, project: { teamId: string | null }, m: Membership[]): boolean {
  if (actor.role === 'FIRM_MANAGER') return true;
  return actor.role === 'SUPERVISOR' && can(actor.role, 'checklist.build') && isTeamSupervisor(m, actor.userId, project.teamId);
}

/** Project visibility: manager sees all; supervisor/staff see projects of teams they belong to. */
export function canViewProject(actor: { userId: string; role: Role }, project: { teamId: string | null }, m: Membership[]): boolean {
  if (actor.role === 'FIRM_MANAGER') return true;
  if (actor.role === 'PLATFORM_ADMIN') return false;
  return isMember(m, actor.userId, project.teamId);
}

/** Approval at supervisor level: manager, or the supervisor of the project's team. Manager level: manager only. */
export function canApprove(level: 'SUPERVISOR' | 'MANAGER', actor: { userId: string; role: Role }, project: { teamId: string | null }, m: Membership[]): boolean {
  if (level === 'MANAGER') return actor.role === 'FIRM_MANAGER';
  if (actor.role === 'FIRM_MANAGER') return true;
  return actor.role === 'SUPERVISOR' && isTeamSupervisor(m, actor.userId, project.teamId);
}

// ---------- دسترسی اختصاصی هر کارمند (روی نقش پایه اضافه یا کم می‌شود) ----------
export interface UserPerms { grant: Action[]; deny: Action[] }
/** دسترسی‌هایی که مدیر می‌تواند به کارمند بدهد یا بگیرد، همراه با عنوان و گروه. دسترسی‌های حساس (مدیریت کاربر/تیم/موسسه، ایمیل، تأیید مدیر) عمداً اینجا نیست. */
export const DELEGABLE: { action: Action; label: string; group: string }[] = [
  { action: 'customer.read', label: 'مشاهده مشتریان', group: 'مشتریان' }, { action: 'customer.write', label: 'ایجاد و ویرایش مشتری', group: 'مشتریان' }, { action: 'customer.note', label: 'ثبت یادداشت مشتری', group: 'مشتریان' }, { action: 'dossier.write', label: 'ویرایش پرونده مالیاتی', group: 'مشتریان' },
  { action: 'project.read', label: 'مشاهده پروژه‌ها', group: 'پروژه‌ها' }, { action: 'project.write', label: 'ایجاد و ویرایش پروژه', group: 'پروژه‌ها' }, { action: 'dashboard.view', label: 'مشاهده داشبورد', group: 'پروژه‌ها' }, { action: 'inbox.view', label: 'صندوق کارها', group: 'پروژه‌ها' },
  { action: 'template.read', label: 'مشاهده قالب‌ها', group: 'چک‌لیست' }, { action: 'template.save', label: 'ذخیره قالب', group: 'چک‌لیست' }, { action: 'template.manage', label: 'مدیریت قالب‌های سفارشی', group: 'چک‌لیست' }, { action: 'checklist.build', label: 'ساخت چک‌لیست', group: 'چک‌لیست' }, { action: 'checklist.publish', label: 'انتشار چک‌لیست', group: 'چک‌لیست' }, { action: 'checklist.export', label: 'خروجی اکسل چک‌لیست', group: 'چک‌لیست' },
  { action: 'item.execute', label: 'اجرای آیتم‌ها', group: 'اجرا و تأیید' }, { action: 'item.approve.supervisor', label: 'تأیید سطح سرپرست', group: 'اجرا و تأیید' }, { action: 'evidence.upload', label: 'بارگذاری مدرک', group: 'اجرا و تأیید' },
  { action: 'ticket.manage', label: 'مدیریت تیکت‌ها', group: 'پشتیبانی' }, { action: 'notification.view', label: 'مشاهده اعلان‌ها', group: 'پشتیبانی' },
  { action: 'finance.manage', label: 'امور مالی (قراردادها و دریافت‌ها)', group: 'مالی' }, { action: 'invoice.manage', label: 'صورتحساب مؤدیان (ثبت و ارسال فاکتور)', group: 'مالی' },
  { action: 'report.project', label: 'تهیه‌ی گزارش رسیدگی (Word)', group: 'گزارش رسیدگی' }, { action: 'meeting.write', label: 'ثبت خلاصه‌ی جلسات پروژه', group: 'گزارش رسیدگی' },
  { action: 'time.log', label: 'ثبت ساعت کار خود', group: 'ساعت کار' }, { action: 'time.manage', label: 'مدیریت ساعت کار (بودجه‌ی زمان، برنامه‌ریزی نیروها، دیدن ساعت همه)', group: 'ساعت کار' },
  { action: 'sign.request', label: 'درخواست امضای الکترونیک (گزارش و قرارداد)', group: 'امضای الکترونیک' },
  { action: 'fs.view', label: 'مشاهده صورت‌های مالی', group: 'صورت‌های مالی' }, { action: 'fs.upload', label: 'بارگذاری صورت مالی', group: 'صورت‌های مالی' }, { action: 'fs.remark', label: 'ثبت ملاحظات', group: 'صورت‌های مالی' }, { action: 'fs.manage', label: 'مدیریت صورت‌های مالی', group: 'صورت‌های مالی' },
];
const DELEG = new Set<string>(DELEGABLE.map((d) => d.action));
export const isDelegable = (a: string): a is Action => DELEG.has(a);
/** فقط سرپرست و کارمند دسترسی اختصاصی می‌گیرند؛ مدیر موسسه همه‌چیز را دارد و مشتری فقط پرتال. */
export const canHavePerms = (role: string) => role === 'SUPERVISOR' || role === 'STAFF';

export function parsePerms(json: string | null | undefined): UserPerms {
  let o: { grant?: unknown; deny?: unknown } = {}; try { o = JSON.parse(json ?? '{}') ?? {}; } catch { /* خالی */ }
  const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Action => typeof x === 'string' && isDelegable(x)) : []);
  const deny = pick(o.deny); return { deny, grant: pick(o.grant).filter((a) => !deny.includes(a)) };
}
/** دسترسی نهایی: ممنوعیت اختصاصی از همه قوی‌تر است، بعد مجوز اختصاصی، بعد نقش. */
export function canWith(role: Role, perms: UserPerms | null | undefined, action: Action): boolean {
  if (perms && canHavePerms(role) && isDelegable(action)) { if (perms.deny.includes(action)) return false; if (perms.grant.includes(action)) return true; }
  return can(role, action);
}

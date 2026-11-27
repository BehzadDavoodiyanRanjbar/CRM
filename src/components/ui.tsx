import Link from 'next/link';
import { toFaDigits } from '@/lib/text';
import { ROLE_LABELS } from '@/lib/labels';
import { canDo, type Ctx } from '@/lib/dal/core';
import { logoutAction } from '@/app/actions';
import { ShellFrame } from './shell-frame';
import { AppHeader, type NavEntry } from './app-header';

export const fa = (v: number | string | null | undefined) => (v === null || v === undefined ? '—' : toFaDigits(String(v)));
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : toFaDigits(String(Math.round(v * 1000) / 10)) + '٪');
/** دقیقه → «ساعت:دقیقه» با ارقام فارسی */
export const hm = (m: number | null | undefined) => (m === null || m === undefined ? '—' : toFaDigits(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`));
export const rial = (v: number | null | undefined) => (v === null || v === undefined ? '—' : toFaDigits(v.toLocaleString('en-US')));

export { Flash } from './feedback';

export function Bar({ value, label }: { value: number; label?: string }) {
  const p = Math.max(0, Math.min(1, value));
  return (<div className="w-full"><div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-brand" style={{ width: `${p * 100}%` }} /></div>{label && <div className="mt-1 text-xs text-slate-600">{label}</div>}</div>);
}

export function Shell({ ctx, name, unread = 0, trialDays = null, children }: { ctx: Ctx; name: string; unread?: number; trialDays?: number | null; children: React.ReactNode }) {
  const staff = ctx.role !== 'PLATFORM_ADMIN' && ctx.role !== 'CLIENT';
  const mgr = ctx.role === 'FIRM_MANAGER';
  const lead = mgr || ctx.role === 'SUPERVISOR';
  type Link1 = { href: string; label: string; show: boolean };
  type Entry = Link1 | { label: string; items: Link1[] };
  // ترتیب منو = ترتیب انجام کار: روزمره ← اطلاعات پایه ← اجرای کار ← مالی ← کنترل و گزارش ← تنظیمات
  const entries: Entry[] = [
    { href: '/portal', label: 'خانه', show: ctx.role === 'CLIENT' },
    { href: '/portal/tickets', label: 'تیکت‌ها', show: ctx.role === 'CLIENT' },
    { href: '/dashboard', label: 'داشبورد', show: lead || (staff && canDo(ctx, 'dashboard.view')) },
    { href: '/inbox', label: 'کارتابل من', show: staff },
    { label: 'اطلاعات پایه', items: [
      { href: '/customers', label: 'مشتریان', show: lead || (staff && canDo(ctx, 'customer.read')) },
      { href: '/templates', label: 'کتابخانه‌ی قالب‌ها', show: lead || (staff && canDo(ctx, 'template.read')) },
      { href: '/admin/users', label: 'کاربران', show: mgr },
      { href: '/admin/teams', label: 'تیم‌ها', show: mgr },
      { href: '/admin/weights', label: 'وزن گروه‌ها', show: mgr }] },
    { label: 'اجرای کار', items: [
      { href: '/projects', label: 'پروژه‌ها', show: staff },
      { href: '/time', label: 'ساعت کار', show: staff && canDo(ctx, 'time.log') },
      { href: '/tickets', label: 'تیکت‌های مشتریان', show: lead || (staff && canDo(ctx, 'ticket.manage')) }] },
    { label: 'مالی', items: [
      { href: '/contracts', label: 'قراردادها', show: mgr || (staff && canDo(ctx, 'finance.manage')) },
      { href: '/invoices', label: 'فاکتورهای مؤدیان', show: mgr || (staff && canDo(ctx, 'invoice.manage')) },
      { href: '/receipts', label: 'دریافت‌ها', show: mgr || (staff && canDo(ctx, 'finance.manage')) },
      { href: '/finance', label: 'درآمد و مطالبات', show: mgr || (staff && canDo(ctx, 'finance.manage')) }] },
    { label: 'کنترل و گزارش', items: [
      { href: '/reports', label: 'گزارشات', show: lead },
      { href: '/time/profitability', label: 'سودآوری پروژه‌ها', show: staff && canDo(ctx, 'time.rates') },
      { href: '/quality', label: 'استقلال و کیفیت', show: staff && canDo(ctx, 'quality.declare') }] },
    { label: 'تنظیمات', items: [
      { href: '/admin/email', label: 'تنظیمات ایمیل', show: mgr },
      { href: '/admin/reminders', label: 'یادآوری‌ها', show: mgr },
      { href: '/admin/tax', label: 'تنظیمات مؤدیان', show: mgr },
      { href: '/admin/tax/scenarios', label: 'سناریوهای آزمایشی', show: mgr },
      { href: '/admin/tax/units', label: 'واحدهای اندازه‌گیری', show: mgr }] },
    { href: '/notifications', label: unread > 0 ? `اعلان‌ها (${fa(unread)})` : 'اعلان‌ها', show: ctx.role !== 'PLATFORM_ADMIN' },
    { href: '/platform', label: 'موسسه‌ها', show: ctx.role === 'PLATFORM_ADMIN' },
  ];
  const menu = entries.flatMap((e): Entry[] => {
    if ('items' in e) { const items = e.items.filter((i) => i.show); if (items.length === 1) return [items[0]]; return items.length ? [{ ...e, items }] : []; }
    return e.show ? [e] : [];
  });
  const nav: NavEntry[] = menu.map((e) => ('items' in e ? { label: e.label, items: e.items.map(({ href, label }) => ({ href, label })) } : { href: e.href, label: e.label }));
  return (
    <ShellFrame
      header={<AppHeader home={ctx.role === 'CLIENT' ? '/portal' : '/'} entries={nav} who={`${name} (${ROLE_LABELS[ctx.role]})`} logout={logoutAction} />}
      trialNote={trialDays !== null && ctx.role !== 'CLIENT' ? <>دوره‌ی آزمایشی رایگان: <b>{fa(trialDays)} روز</b> باقی مانده است. برای ادامه‌ی کار پس از پایان دوره با پشتیبانی تماس بگیرید.</> : undefined}>
      {children}
    </ShellFrame>
  );
}

import { STATUS_LABELS, QC_LABELS, type FinalStatus, type QcResult } from '@/lib/rules/constants';
const TONE: Partial<Record<FinalStatus, string>> = {
  DONE: 'bg-green-100 text-green-800', OVERDUE: 'bg-orange-100 text-orange-800', CRITICAL: 'bg-red-100 text-red-800', NEEDS_DOCS: 'bg-amber-100 text-amber-800',
  HAS_MISMATCH: 'bg-red-50 text-red-700', FOLLOW_UP: 'bg-yellow-100 text-yellow-800', IN_PROGRESS: 'bg-blue-100 text-blue-800', OUT_OF_CONTRACT: 'bg-slate-200 text-slate-700',
};
export function StatusBadge({ s }: { s: FinalStatus | null }) {
  if (!s) return <span className="text-slate-400">—</span>;
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${TONE[s] ?? 'bg-slate-100 text-slate-700'}`}>{STATUS_LABELS[s]}</span>;
}
export function QcBadge({ q }: { q: QcResult }) { return q ? <span className="text-xs text-slate-700">{QC_LABELS[q]}</span> : <span className="text-slate-400">—</span>; }

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (<div className="card"><div className="text-xs text-slate-500">{label}</div><div className="text-2xl font-bold mt-1">{value}</div>{sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}</div>);
}

import { todayJalali } from '@/lib/jalali';
export const faDate = (d: Date | null | undefined) => (d ? toFaDigits(todayJalali(d)) : '—');

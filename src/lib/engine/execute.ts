import type { EItem } from './types';
import { EngineError } from './edit';
import { executionPatch } from './validation';
import { regDefOf, validateRegRows } from './register';
import { computeQc } from '../rules/status';

export interface WpDef { k: string; l: string; o?: string[] }
/** Workpaper input columns carried by an item (set at import time from the reference file). */
export function wpDefsOf(extra: Record<string, string | number>): WpDef[] {
  try { const v = JSON.parse(String(extra._wp ?? '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
}
const wpValues = (extra: Record<string, string | number>) => JSON.stringify(Object.keys(extra).filter((k) => k.startsWith('wp:') || k === 'reg').sort().map((k) => [k, extra[k]]));

export type ActorRole = 'PLATFORM_ADMIN' | 'FIRM_MANAGER' | 'SUPERVISOR' | 'STAFF' | 'CLIENT';
export interface Actor { userId: string; role: ActorRole }

const EXEC_FIELDS = ['status', 'progress', 'doneDate', 'docs', 'amountRial', 'mismatch', 'correctiveAction'] as const;

/**
 * Execution update by the assignee (or a supervisor/manager).
 * - DONE ⇒ progress 100 and done date (default today); leaving DONE clears the done date; NOT_DONE ⇒ progress 0.
 * - Staff cannot set or change «خارج از قرارداد» (a supervisor decision).
 * - If the item already carries an approval and a QC-relevant field really changes, approvals are reset:
 *   a signature must always refer to the data that was approved.
 */
export function applyExecutionUpdate(item: EItem, rawPatch: unknown, actor: Actor, today: string): EItem {
  if (actor.role === 'PLATFORM_ADMIN' || actor.role === 'CLIENT') throw new EngineError('دسترسی مجاز نیست');
  if (actor.role === 'STAFF') {
    if (item.assigneeId !== actor.userId || !item.published) throw new EngineError('این آیتم به شما ارجاع نشده است');
    if (item.status === 'OUT_OF_CONTRACT') throw new EngineError('این آیتم خارج از قرارداد است');
  }
  const p = executionPatch.parse(rawPatch);
  if (actor.role === 'STAFF' && p.status === 'OUT_OF_CONTRACT') throw new EngineError('علامت‌گذاری «خارج از قرارداد» با سرپرست است');

  const next: EItem = { ...item };
  if (p.status !== undefined) next.status = p.status;
  if (p.progress !== undefined) next.progress = p.progress;
  if (p.doneDate !== undefined) next.doneDate = p.doneDate;
  if (p.docs !== undefined) next.docs = p.docs;
  if (p.amountRial !== undefined) next.amountRial = p.amountRial;
  if (p.mismatch !== undefined) next.mismatch = p.mismatch;
  if (p.correctiveAction !== undefined) next.correctiveAction = p.correctiveAction;
  if (p.notes !== undefined) next.notes = p.notes;
  if (p.reg !== undefined) {
    const def = regDefOf(item.extra);
    if (!def) throw new EngineError('این آیتم جدول ثبتی ندارد');
    const rows = validateRegRows(def, p.reg);
    const extra = { ...(next.extra) };
    if (rows.length) extra.reg = JSON.stringify(rows); else delete extra.reg;
    next.extra = extra;
  }
  if (p.wp !== undefined) {
    const defs = wpDefsOf(item.extra);
    const extra = { ...next.extra };
    for (const [k, raw] of Object.entries(p.wp)) {
      const d = defs.find((x) => x.k === k);
      if (!d) throw new EngineError('ستون کاربرگ نامعتبر است');
      const v = raw.trim();
      if (v && d.o && !d.o.includes(v)) throw new EngineError(`مقدار «${d.l}» نامعتبر است`);
      if (v) extra[`wp:${k}`] = v; else delete extra[`wp:${k}`];
    }
    next.extra = extra;
  }

  if (next.status === 'DONE') {
    if (p.progress === undefined) next.progress = 100;
    if (p.doneDate === undefined && !next.doneDate) next.doneDate = today;
  } else {
    if (p.doneDate === undefined && item.status === 'DONE') next.doneDate = null;
    if (next.status === 'NOT_DONE' && p.progress === undefined) next.progress = 0;
  }

  const changed = EXEC_FIELDS.some((f) => next[f] !== item[f]) || wpValues(next.extra) !== wpValues(item.extra);
  if (changed && (item.supervisorApproval === 'APPROVED' || item.managerApproval === 'APPROVED')) {
    next.supervisorApproval = 'PENDING';
    next.managerApproval = 'PENDING';
  }
  return next;
}

export type ApprovalLevel = 'SUPERVISOR' | 'MANAGER';

/** Three-level approval: staff → supervisor (level ≥ 2) → manager (level 3). Supervisor must sign first. */
export function approve(item: EItem, level: ApprovalLevel, actor: Actor): EItem {
  if (!item.published) throw new EngineError('آیتم هنوز منتشر نشده است');
  if (item.status !== 'DONE') throw new EngineError('فقط آیتم انجام‌شده قابل تأیید است');
  if (level === 'SUPERVISOR') {
    if (actor.role !== 'SUPERVISOR' && actor.role !== 'FIRM_MANAGER') throw new EngineError('تأیید سطح ۲ فقط با سرپرست یا مدیر موسسه است');
    if (item.controlLevel < 2) throw new EngineError('این آیتم سطح کنترل ۱ است و نیازی به تأیید ندارد');
    if (item.supervisorApproval === 'APPROVED') return item;
    return { ...item, supervisorApproval: 'APPROVED' };
  }
  if (actor.role !== 'FIRM_MANAGER') throw new EngineError('تأیید سطح ۳ فقط با مدیر موسسه است');
  if (item.controlLevel < 3) throw new EngineError('این آیتم به تأیید سطح ۳ نیاز ندارد');
  if (item.supervisorApproval !== 'APPROVED') throw new EngineError('ابتدا باید سرپرست تأیید کند');
  if (item.managerApproval === 'APPROVED') return item;
  return { ...item, managerApproval: 'APPROVED' };
}

/** Withdraw an approval. Withdrawing the supervisor's approval also withdraws the manager's. */
export function revokeApproval(item: EItem, level: ApprovalLevel, actor: Actor): EItem {
  if (level === 'SUPERVISOR') {
    if (actor.role !== 'SUPERVISOR' && actor.role !== 'FIRM_MANAGER') throw new EngineError('دسترسی مجاز نیست');
    return { ...item, supervisorApproval: 'PENDING', managerApproval: 'PENDING' };
  }
  if (actor.role !== 'FIRM_MANAGER') throw new EngineError('دسترسی مجاز نیست');
  return { ...item, managerApproval: 'PENDING' };
}

export function qcOf(item: EItem) {
  return computeQc({ status: item.status, controlLevel: item.controlLevel, supervisorApproval: item.supervisorApproval, managerApproval: item.managerApproval });
}

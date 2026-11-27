import type { EItem } from './types';
import { computeFinalStatus, computeQc, lateDays, plannedDateFor } from '../rules/status';
import { summarize, type ProgressSummary } from '../rules/progress';
import { scoreItem, type Bands, type RiskLevel } from '../rules/risk';
import type { FinalStatus, QcResult } from '../rules/constants';

export interface EvaluatedItem extends EItem {
  plannedDate: string | null;
  finalStatus: FinalStatus | null;
  lateDays: number | null;
  qc: QcResult;
  riskScore: number | null;
  riskLevel: RiskLevel | null;
}

export function evaluateItem(item: EItem, projectStart: string | null, today: string, bands?: Bands): EvaluatedItem {
  const plannedDate = plannedDateFor(item, projectStart);
  const finalStatus = computeFinalStatus({ status: item.status, mismatch: item.mismatch, docs: item.docs, plannedDate }, today);
  const risk = item.riskMethod ? scoreItem(item.riskMethod, item.riskP, item.riskI, item.riskL, bands) : { score: null, level: null };
  return {
    ...item, plannedDate, finalStatus,
    lateDays: lateDays({ status: item.status, plannedDate }, today),
    qc: computeQc({ status: item.status, controlLevel: item.controlLevel, supervisorApproval: item.supervisorApproval, managerApproval: item.managerApproval }),
    riskScore: risk.score, riskLevel: risk.level,
  };
}

export const evaluateAll = (items: EItem[], start: string | null, today: string, bands?: Bands) => items.map((i) => evaluateItem(i, start, today, bands));

export interface WorkloadRow { assigneeId: string | null; total: number; done: number; overdue: number; waitingApproval: number }

export interface ProjectDashboard extends ProgressSummary {
  overdue: number;
  critical: number;
  needsDocs: number;
  waitingSupervisor: number;
  waitingManager: number;
  draft: number; // unpublished items
  workload: WorkloadRow[];
  risk: { counts: Record<RiskLevel, number>; top: { id: string; title: string; score: number; level: RiskLevel }[] };
}

/** Dashboard of one project (file 1 Dashboard logic + QC queues + workload + risk). Drafts are excluded from progress. */
export function dashboard(items: EvaluatedItem[], weights?: Record<string, number>): ProjectDashboard {
  const live = items.filter((i) => i.published);
  const s = summarize(live.map((i) => ({ finalStatus: i.finalStatus, qc: i.qc, weightGroup: i.weightGroup })), weights);
  const count = (st: FinalStatus) => s.counts[st] ?? 0;
  const byUser = new Map<string | null, WorkloadRow>();
  for (const i of live) {
    if (!i.finalStatus || i.finalStatus === 'OUT_OF_CONTRACT') continue;
    const w = byUser.get(i.assigneeId) ?? { assigneeId: i.assigneeId, total: 0, done: 0, overdue: 0, waitingApproval: 0 };
    w.total++;
    if (i.finalStatus === 'DONE') w.done++;
    if (i.finalStatus === 'OVERDUE') w.overdue++;
    if (i.qc === 'WAITING_SUPERVISOR' || i.qc === 'WAITING_MANAGER') w.waitingApproval++;
    byUser.set(i.assigneeId, w);
  }
  const counts: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  const scored = items.filter((i) => i.riskScore !== null && i.riskLevel !== null);
  for (const i of scored) counts[i.riskLevel!]++;
  const top = scored.sort((a, b) => b.riskScore! - a.riskScore!).slice(0, 10).map((i) => ({ id: i.id, title: i.title, score: i.riskScore!, level: i.riskLevel! }));
  return {
    ...s,
    overdue: count('OVERDUE'), critical: count('CRITICAL'), needsDocs: count('NEEDS_DOCS'),
    waitingSupervisor: live.filter((i) => i.qc === 'WAITING_SUPERVISOR').length,
    waitingManager: live.filter((i) => i.qc === 'WAITING_MANAGER').length,
    draft: items.length - live.length,
    workload: [...byUser.values()],
    risk: { counts, top },
  };
}

export interface ProjectBundle { projectId: string; name: string; items: EvaluatedItem[] }

/** Per-project dashboards plus a combined one (used for team and customer dashboards). */
export function aggregate(projects: ProjectBundle[], weights?: Record<string, number>) {
  return {
    projects: projects.map((p) => ({ projectId: p.projectId, name: p.name, dashboard: dashboard(p.items, weights) })),
    combined: dashboard(projects.flatMap((p) => p.items), weights),
  };
}

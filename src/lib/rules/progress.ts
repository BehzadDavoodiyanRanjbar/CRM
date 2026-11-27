import { DEFAULT_WEIGHTS, type FinalStatus } from './constants';

export interface ProgressItem {
  finalStatus: FinalStatus | null;
  qc: 'WAITING_SUPERVISOR' | 'WAITING_MANAGER' | 'APPROVED' | null;
  weightGroup: string | null;
}

export interface GroupProgress { group: string; total: number; done: number; progress: number; weight: number }

export interface ProgressSummary {
  total: number; // items with a status and not out of contract
  done: number; // final status DONE
  physical: number; // done / total (0..1)
  approvedDone: number; // done AND QC approved
  approvedProgress: number; // approvedDone / total
  weighted: number; // see summarize()
  groups: GroupProgress[];
  counts: Partial<Record<FinalStatus, number>>;
  outOfContract: number;
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);

/**
 * File 1 Dashboard logic.
 * total = status set AND final ≠ OUT_OF_CONTRACT; done = final = DONE; physical = done/total.
 * Group progress = done_g / total_g. Weighted = Σ(w_g·p_g) / Σ w_g over ALL configured groups
 * (groups with no items add 0 but keep their weight — same as the sheet).
 * If no item belongs to a weighted group, weighted falls back to physical.
 */
export function summarize(items: ProgressItem[], weights: Record<string, number> = DEFAULT_WEIGHTS): ProgressSummary {
  const counts: Partial<Record<FinalStatus, number>> = {};
  let total = 0, done = 0, approvedDone = 0, outOfContract = 0;
  const byGroup = new Map<string, { total: number; done: number }>();

  for (const it of items) {
    if (!it.finalStatus) continue;
    counts[it.finalStatus] = (counts[it.finalStatus] ?? 0) + 1;
    if (it.finalStatus === 'OUT_OF_CONTRACT') { outOfContract++; continue; }
    total++;
    const isDone = it.finalStatus === 'DONE';
    if (isDone) { done++; if (it.qc === 'APPROVED') approvedDone++; }
    if (it.weightGroup) {
      const g = byGroup.get(it.weightGroup) ?? { total: 0, done: 0 };
      g.total++; if (isDone) g.done++;
      byGroup.set(it.weightGroup, g);
    }
  }

  const groupNames = new Set<string>([...Object.keys(weights), ...byGroup.keys()]);
  const groups: GroupProgress[] = [...groupNames].map((group) => {
    const g = byGroup.get(group) ?? { total: 0, done: 0 };
    return { group, total: g.total, done: g.done, progress: ratio(g.done, g.total), weight: weights[group] ?? 0 };
  });

  const weightSum = Object.values(weights).reduce((a, b) => a + b, 0);
  const anyWeighted = [...byGroup.keys()].some((g) => weights[g] !== undefined);
  const weighted = anyWeighted && weightSum > 0
    ? groups.reduce((s, g) => s + g.weight * g.progress, 0) / weightSum
    : ratio(done, total);

  return {
    total, done, physical: ratio(done, total), approvedDone, approvedProgress: ratio(approvedDone, total),
    weighted, groups, counts, outOfContract,
  };
}

/** Weights must sum to 1 (file check: ROUND(sum,4)=1). */
export function weightsValid(w: Record<string, number>): boolean {
  return Math.round(Object.values(w).reduce((a, b) => a + b, 0) * 10000) / 10000 === 1;
}

import { describe, it, expect } from 'vitest';
import { computeFinalStatus, computeQc, lateDays, plannedDateFor } from '@/lib/rules/status';
import { summarize, weightsValid, type ProgressItem } from '@/lib/rules/progress';
import { riskScore, riskLevel, scoreItem, SS_BANDS, TAX_BANDS } from '@/lib/rules/risk';
import { DEFAULT_WEIGHTS } from '@/lib/rules/constants';
import type { InputStatus, Mismatch, Docs } from '@/lib/rules/constants';

const TODAY = '1405/07/20';
const base = { mismatch: 'NONE' as Mismatch, docs: null as Docs | null, plannedDate: null as string | null };
const fs = (status: InputStatus | null, o: Partial<typeof base> = {}) => computeFinalStatus({ status, ...base, ...o }, TODAY);

describe('auto status — file 1 column X, one test per rule', () => {
  it('rule 1: empty input status → no final status', async () => {
    expect(fs(null)).toBeNull();
    expect(fs(null, { mismatch: 'MAJOR', docs: 'INCOMPLETE', plannedDate: '1405/01/01' })).toBeNull();
  });
  it('rule 2: out of contract', async () => {
    expect(fs('OUT_OF_CONTRACT')).toBe('OUT_OF_CONTRACT');
  });
  it('rule 3: mismatch MAJOR → critical (MINOR does not)', async () => {
    expect(fs('IN_PROGRESS', { mismatch: 'MAJOR' })).toBe('CRITICAL');
    expect(fs('IN_PROGRESS', { mismatch: 'MINOR' })).toBe('IN_PROGRESS');
  });
  it('rule 4: docs INCOMPLETE → needs docs (COMPLETE does not)', async () => {
    expect(fs('IN_PROGRESS', { docs: 'INCOMPLETE' })).toBe('NEEDS_DOCS');
    expect(fs('IN_PROGRESS', { docs: 'COMPLETE' })).toBe('IN_PROGRESS');
  });
  it('rule 5: done when neither critical nor needs-docs', async () => {
    expect(fs('DONE')).toBe('DONE');
    expect(fs('DONE', { docs: 'COMPLETE', mismatch: 'MINOR' })).toBe('DONE');
  });
  it('rule 6: overdue when planned date is strictly before today and not done', async () => {
    expect(fs('NOT_DONE', { plannedDate: '1405/07/19' })).toBe('OVERDUE');
    expect(fs('IN_PROGRESS', { plannedDate: '1405/01/01' })).toBe('OVERDUE');
    expect(fs('FOLLOW_UP', { plannedDate: '1405/07/19' })).toBe('OVERDUE');
    expect(fs('HAS_MISMATCH', { plannedDate: '1405/07/19' })).toBe('OVERDUE');
  });
  it('overdue boundary: planned date == today is NOT overdue; tomorrow is not overdue', async () => {
    expect(fs('NOT_DONE', { plannedDate: '1405/07/20' })).toBe('NOT_DONE');
    expect(fs('NOT_DONE', { plannedDate: '1405/07/21' })).toBe('NOT_DONE');
    expect(fs('NOT_DONE', { plannedDate: '1405/07/19' })).toBe('OVERDUE');
  });
  it('overdue boundary across month and year edges', async () => {
    expect(computeFinalStatus({ status: 'NOT_DONE', ...base, plannedDate: '1405/06/31' }, '1405/07/01')).toBe('OVERDUE');
    expect(computeFinalStatus({ status: 'NOT_DONE', ...base, plannedDate: '1404/12/29' }, '1405/01/01')).toBe('OVERDUE');
    expect(computeFinalStatus({ status: 'NOT_DONE', ...base, plannedDate: '1405/01/01' }, '1405/01/01')).toBe('NOT_DONE');
  });
  it('rule 7: otherwise the input status; no planned date → never overdue', async () => {
    expect(fs('NOT_DONE')).toBe('NOT_DONE');
    expect(fs('FOLLOW_UP')).toBe('FOLLOW_UP');
    expect(fs('HAS_MISMATCH')).toBe('HAS_MISMATCH');
  });
  it('precedence: out of contract > critical > needs docs > done > overdue', async () => {
    expect(fs('OUT_OF_CONTRACT', { mismatch: 'MAJOR', docs: 'INCOMPLETE', plannedDate: '1405/01/01' })).toBe('OUT_OF_CONTRACT');
    expect(fs('DONE', { mismatch: 'MAJOR', docs: 'INCOMPLETE' })).toBe('CRITICAL');
    expect(fs('DONE', { docs: 'INCOMPLETE', plannedDate: '1405/01/01' })).toBe('NEEDS_DOCS');
    expect(fs('DONE', { plannedDate: '1405/01/01' })).toBe('DONE'); // done beats overdue
    expect(fs('IN_PROGRESS', { docs: 'INCOMPLETE', plannedDate: '1405/01/01' })).toBe('NEEDS_DOCS'); // needs docs beats overdue
    expect(fs('IN_PROGRESS', { mismatch: 'MAJOR', plannedDate: '1405/01/01' })).toBe('CRITICAL'); // critical beats overdue
  });
});

describe('planned date and late days', () => {
  it('day 1 = project start date (file formula start + H − 1)', async () => {
    expect(plannedDateFor({ plannedDay: 1 }, '1405/07/13')).toBe('1405/07/13');
    expect(plannedDateFor({ plannedDay: 8 }, '1405/07/13')).toBe('1405/07/20');
    expect(plannedDateFor({ plannedDay: 30 }, '1405/07/13')).toBe('1405/08/12'); // Mehr has 30 days
  });
  it('override wins; missing day or start → null', async () => {
    expect(plannedDateFor({ plannedDay: 8, plannedDateOverride: '1405/09/01' }, '1405/07/13')).toBe('1405/09/01');
    expect(plannedDateFor({ plannedDay: null }, '1405/07/13')).toBeNull();
    expect(plannedDateFor({ plannedDay: 3 }, null)).toBeNull();
  });
  it('late days only when planned < today and not done / out of contract', async () => {
    expect(lateDays({ status: 'NOT_DONE', plannedDate: '1405/07/15' }, TODAY)).toBe(5);
    expect(lateDays({ status: 'NOT_DONE', plannedDate: TODAY }, TODAY)).toBeNull();
    expect(lateDays({ status: 'DONE', plannedDate: '1405/07/15' }, TODAY)).toBeNull();
    expect(lateDays({ status: 'OUT_OF_CONTRACT', plannedDate: '1405/07/15' }, TODAY)).toBeNull();
    expect(lateDays({ status: null, plannedDate: '1405/07/15' }, TODAY)).toBeNull();
  });
});

describe('3-level QC — file 1 column Y', () => {
  const q = (controlLevel: number, s: 'PENDING' | 'APPROVED', m: 'PENDING' | 'APPROVED', status: InputStatus | null = 'DONE') =>
    computeQc({ status, controlLevel, supervisorApproval: s, managerApproval: m });
  it('not done → no QC result', async () => {
    expect(q(3, 'PENDING', 'PENDING', 'IN_PROGRESS')).toBeNull();
    expect(q(2, 'APPROVED', 'APPROVED', null)).toBeNull();
  });
  it('level 1 needs no approval', async () => {
    expect(q(1, 'PENDING', 'PENDING')).toBe('APPROVED');
  });
  it('level 2 needs supervisor only', async () => {
    expect(q(2, 'PENDING', 'PENDING')).toBe('WAITING_SUPERVISOR');
    expect(q(2, 'APPROVED', 'PENDING')).toBe('APPROVED');
    expect(q(2, 'PENDING', 'APPROVED')).toBe('WAITING_SUPERVISOR'); // manager alone is not enough
  });
  it('level 3 needs supervisor first, then manager', async () => {
    expect(q(3, 'PENDING', 'PENDING')).toBe('WAITING_SUPERVISOR');
    expect(q(3, 'PENDING', 'APPROVED')).toBe('WAITING_SUPERVISOR');
    expect(q(3, 'APPROVED', 'PENDING')).toBe('WAITING_MANAGER');
    expect(q(3, 'APPROVED', 'APPROVED')).toBe('APPROVED');
  });
  it('uses the INPUT status: a done item with critical mismatch still has a QC result', async () => {
    expect(q(2, 'PENDING', 'PENDING', 'DONE')).toBe('WAITING_SUPERVISOR');
  });
});

describe('progress — file 1 Dashboard', () => {
  const it_ = (finalStatus: ProgressItem['finalStatus'], weightGroup: string | null, qc: ProgressItem['qc'] = null): ProgressItem => ({ finalStatus, weightGroup, qc });
  it('physical = done ÷ total; out of contract and no-status items are excluded', async () => {
    const s = summarize([it_('DONE', 'حسابداری'), it_('NOT_DONE', 'حسابداری'), it_('OUT_OF_CONTRACT', 'حسابداری'), it_(null, 'حسابداری')]);
    expect(s.total).toBe(2); expect(s.done).toBe(1); expect(s.physical).toBe(0.5); expect(s.outOfContract).toBe(1);
  });
  it('critical / needs-docs / overdue count in total but not in done', async () => {
    const s = summarize([it_('DONE', null), it_('CRITICAL', null), it_('NEEDS_DOCS', null), it_('OVERDUE', null)]);
    expect(s.total).toBe(4); expect(s.done).toBe(1); expect(s.physical).toBe(0.25);
  });
  it('group progress = done_g ÷ total_g and weighted = Σ w·p ÷ Σ w over ALL configured groups', async () => {
    const items = [it_('DONE', 'حسابداری'), it_('NOT_DONE', 'حسابداری'), it_('DONE', 'مالیات')];
    const s = summarize(items);
    // حسابداری 0.5×0.25 + مالیات 1×0.20, others 0 → 0.325 / 1.0
    expect(s.weighted).toBeCloseTo(0.325, 10);
    expect(s.groups.find((g) => g.group === 'حسابداری')!.progress).toBe(0.5);
    expect(s.groups.find((g) => g.group === 'سامانه‌ها')!.progress).toBe(0); // empty group keeps its weight
  });
  it('weighted falls back to physical when no item has a weighted group', async () => {
    const s = summarize([it_('DONE', 'گروه ناشناخته'), it_('NOT_DONE', null)]);
    expect(s.weighted).toBe(0.5);
  });
  it('approved progress counts only done items with QC approved', async () => {
    const s = summarize([it_('DONE', null, 'APPROVED'), it_('DONE', null, 'WAITING_MANAGER'), it_('NOT_DONE', null)]);
    expect(s.physical).toBeCloseTo(2 / 3, 10);
    expect(s.approvedProgress).toBeCloseTo(1 / 3, 10);
  });
  it('empty input → zeros, never NaN', async () => {
    const s = summarize([]);
    expect(s.physical).toBe(0); expect(s.weighted).toBe(0);
  });
  it('default weights sum to 1 (file check)', async () => {
    expect(weightsValid(DEFAULT_WEIGHTS)).toBe(true);
    expect(weightsValid({ a: 0.5, b: 0.4 })).toBe(false);
  });
});

describe('risk scoring — rules from the files', () => {
  it('file 2: score = P×I×L (max 125) with bands ≤12 / ≤36 / ≤75 / above', async () => {
    expect(riskScore('SS125', 5, 5, 5)).toBe(125);
    expect(riskScore('SS125', 2, 3, 4)).toBe(24);
    expect(riskLevel(12, SS_BANDS)).toBe('LOW'); expect(riskLevel(13, SS_BANDS)).toBe('MEDIUM');
    expect(riskLevel(36, SS_BANDS)).toBe('MEDIUM'); expect(riskLevel(37, SS_BANDS)).toBe('HIGH');
    expect(riskLevel(75, SS_BANDS)).toBe('HIGH'); expect(riskLevel(76, SS_BANDS)).toBe('CRITICAL');
  });
  it('file 4: score = ROUND(P×I×L/125×100) with bands 0–20 / 21–50 / 51–75 / 76+', async () => {
    expect(riskScore('TAX100', 5, 5, 5)).toBe(100);
    expect(riskScore('TAX100', 1, 1, 1)).toBe(1); // 0.8 → 1
    expect(riskScore('TAX100', 2, 3, 4)).toBe(19); // 24×0.8 = 19.2
    expect(riskLevel(20, TAX_BANDS)).toBe('LOW'); expect(riskLevel(21, TAX_BANDS)).toBe('MEDIUM');
    expect(riskLevel(50, TAX_BANDS)).toBe('MEDIUM'); expect(riskLevel(51, TAX_BANDS)).toBe('HIGH');
    expect(riskLevel(75, TAX_BANDS)).toBe('HIGH'); expect(riskLevel(76, TAX_BANDS)).toBe('CRITICAL');
  });
  it('every possible product 1..125 maps to a level in both methods (no gaps)', async () => {
    for (let p = 1; p <= 5; p++) for (let i = 1; i <= 5; i++) for (let l = 1; l <= 5; l++) {
      expect(scoreItem('SS125', p, i, l).level).not.toBeNull();
      const t = scoreItem('TAX100', p, i, l);
      expect(t.score).toBeGreaterThanOrEqual(1); expect(t.score).toBeLessThanOrEqual(100); expect(t.level).not.toBeNull();
    }
  });
  it('invalid or missing factors → no score (file: needs all three)', async () => {
    expect(riskScore('SS125', 5, 5, null)).toBeNull();
    expect(riskScore('TAX100', 0, 3, 3)).toBeNull();
    expect(riskScore('TAX100', 6, 3, 3)).toBeNull();
    expect(riskScore('SS125', 2.5, 3, 3)).toBeNull();
    expect(riskLevel(null, SS_BANDS)).toBeNull();
  });
});

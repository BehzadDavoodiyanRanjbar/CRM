import type { Approval, Docs, InputStatus, Mismatch } from '../rules/constants';
import type { RiskMethod } from '../rules/risk';

/** Plain shapes (no ORM types) so the engine is pure and unit-testable. They mirror the DB models. */
export interface EItem {
  id: string;
  sectionId: string;
  sortOrder: number;
  code: string | null;
  title: string;
  subtitle: string | null;
  role: string | null;
  priority: string | null;
  weightGroup: string | null;
  controlLevel: number;
  legalRef: string | null;
  sourceTemplateItemId: string | null;
  extra: Record<string, string | number>;
  plannedDay: number | null;
  plannedDateOverride: string | null;
  assigneeId: string | null;
  published: boolean;
  status: InputStatus;
  progress: number;
  doneDate: string | null;
  docs: Docs | null;
  amountRial: number | null;
  mismatch: Mismatch;
  correctiveAction: string | null;
  notes: string | null;
  supervisorApproval: Approval;
  managerApproval: Approval;
  riskP: number | null;
  riskI: number | null;
  riskL: number | null;
  riskMethod: RiskMethod | null;
}

export interface ESection { id: string; title: string; kind: string; sourceCode: string | null; sortOrder: number }

export interface TplItem {
  id: string; title: string; subtitle: string | null; role: string | null; priority: string | null; plannedDay: number | null;
  weightGroup: string | null; controlLevel: number; legalRef: string | null; sectionTitle: string | null;
  sectionKind: string; kind: string; code: string | null; extra: Record<string, string | number>; sortOrder: number;
}
export interface Attachment { f: string; n: string }
export interface TplModule { code: string; title: string; items: TplItem[]; instructions?: string | null; attachments?: Attachment[] }
export interface TplSet { key: string; name: string; params: Record<string, unknown>; modules: TplModule[]; instructions?: string | null }

export type IdFn = () => string;

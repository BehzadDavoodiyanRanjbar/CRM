/** داده‌ی گزارش رسیدگی یک پروژه. نسخه‌ی مشتری فیلدهای «فقط داخلی» را ندارد (مقدارشان null/خالی می‌ماند). */
export type ReportVariant = 'CLIENT' | 'INTERNAL';

export interface ReportItem {
  code: string; title: string; statusLabel: string; plannedDate: string | null; doneDate: string | null;
  docsLabel: string | null; mismatch: 'NONE' | 'MINOR' | 'MAJOR'; mismatchLabel: string; amountRial: number | null;
  correctiveAction: string | null; legalRef: string | null;
  /** فقط داخلی */ assignee: string | null; qcLabel: string | null; notes: string | null; riskLabel: string | null;
}
export interface ReportSection { title: string; items: ReportItem[] }
export interface ReportStatement {
  kindLabel: string; periodEnd: string; periodLabel: string | null; software: string | null; rowCount: number;
  totalDebit: number | null; totalCredit: number | null; balanced: boolean | null; byClient: boolean;
  openRemarks: number; resolvedRemarks: number;
  /** فقط داخلی */ remarks: { text: string; open: boolean; author: string; date: string }[];
}
export interface ReportMeeting { date: string; title: string; attendees: string | null; summary: string; decisions: string | null; author: string }

export interface ReportData {
  variant: ReportVariant;
  firm: string; customerName: string; customerNationalId: string | null; dossierTitle: string; dossierType: string;
  projectTitle: string; year: number; startDate: string | null; team: string | null; today: string; preparedBy: string;
  summary: {
    total: number; done: number; physicalPct: number; weightedPct: number; approvedPct: number;
    counts: { label: string; count: number }[]; draftItems: number; outOfContract: number;
    groups: { group: string; total: number; done: number; pct: number }[];
    waitingSupervisor: number; waitingManager: number;
  };
  sections: ReportSection[];
  findings: ReportItem[];
  findingsAmountRial: number;
  statements: ReportStatement[];
  /** فقط داخلی */ meetings: ReportMeeting[];
  /** فقط داخلی */ topRisks: { title: string; level: string; score: number }[];
  conclusion: { text: string; isDraft: boolean };
}

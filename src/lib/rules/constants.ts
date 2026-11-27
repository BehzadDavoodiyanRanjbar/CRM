// Value sets taken from file 1 («لیست‌ها» sheet). Machine codes are stored; labels are for the UI.
export const INPUT_STATUSES = ['NOT_DONE', 'IN_PROGRESS', 'DONE', 'FOLLOW_UP', 'HAS_MISMATCH', 'OUT_OF_CONTRACT'] as const;
export type InputStatus = (typeof INPUT_STATUSES)[number];

// Final (computed) status = input status or one of the automatic ones.
export type FinalStatus = InputStatus | 'CRITICAL' | 'NEEDS_DOCS' | 'OVERDUE';

export const MISMATCH_VALUES = ['NONE', 'MINOR', 'MAJOR'] as const;
export type Mismatch = (typeof MISMATCH_VALUES)[number];

export const DOCS_VALUES = ['COMPLETE', 'INCOMPLETE'] as const;
export type Docs = (typeof DOCS_VALUES)[number];

export const APPROVAL_VALUES = ['PENDING', 'APPROVED'] as const;
export type Approval = (typeof APPROVAL_VALUES)[number];

export type QcResult = 'WAITING_SUPERVISOR' | 'WAITING_MANAGER' | 'APPROVED' | null;

export const STATUS_LABELS: Record<FinalStatus, string> = {
  NOT_DONE: '☐ انجام نشده',
  IN_PROGRESS: '🔵 در حال انجام',
  DONE: '☑ انجام شد',
  FOLLOW_UP: '🟡 نیازمند پیگیری',
  HAS_MISMATCH: '🔴 دارای مغایرت',
  OUT_OF_CONTRACT: '⚫ خارج از قرارداد',
  CRITICAL: '🚨 بحرانی',
  NEEDS_DOCS: '📎 نیازمند مدرک',
  OVERDUE: '⏰ عقب‌افتاده',
};
export const MISMATCH_LABELS: Record<Mismatch, string> = { NONE: 'ندارد', MINOR: 'دارد - جزئی', MAJOR: 'دارد - مهم' };
export const DOCS_LABELS: Record<Docs, string> = { COMPLETE: 'کامل', INCOMPLETE: 'ناقص' };
export const QC_LABELS: Record<Exclude<QcResult, null>, string> = {
  WAITING_SUPERVISOR: '⏳ در انتظار سرپرست',
  WAITING_MANAGER: '⏳ در انتظار مدیر',
  APPROVED: '✔ تأییدشده',
};

// Default group weights from file 1 («اطلاعات شرکت» B35:B41). Editable per firm.
export const DEFAULT_WEIGHTS: Record<string, number> = {
  'حسابداری': 0.25,
  'مالیات': 0.2,
  'سامانه‌ها': 0.15,
  'بیمه و حقوق': 0.15,
  'کنترل و مغایرت‌گیری': 0.1,
  'صورت‌های مالی': 0.1,
  'گزارش مدیریت و تحویل': 0.05,
};

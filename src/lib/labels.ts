export const DOSSIER_TYPES = ['ACCOUNTING', 'AUDIT', 'INSURANCE', 'TAX', 'OTHER'] as const;
export type DossierType = (typeof DOSSIER_TYPES)[number];
export const DOSSIER_LABELS: Record<DossierType, string> = {
  ACCOUNTING: 'حسابداری', AUDIT: 'حسابرسی', INSURANCE: 'بیمه', TAX: 'مالیاتی', OTHER: 'سایر پرونده‌ها',
};
export const ROLE_LABELS = {
  PLATFORM_ADMIN: 'مدیر پلتفرم', FIRM_MANAGER: 'مدیر موسسه', SUPERVISOR: 'سرپرست', STAFF: 'کارشناس', CLIENT: 'مشتری',
} as const;
export const LEGAL_NOTE = 'مراجع قانونی باید با آخرین مقررات تطبیق داده شود';
export const SECTION_KIND_LABELS: Record<string, string> = { question: 'پرسش کنترلی', form: 'فرم/جدول', reference: 'مرجع و پارامتر', custom: 'سفارشی' };

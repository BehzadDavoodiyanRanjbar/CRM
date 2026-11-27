export type SectionKind = 'question' | 'form' | 'reference';

export interface ParsedItem {
  code: string | null;
  title: string;
  subtitle: string | null;
  role: string | null;
  priority: string | null;
  plannedDay: number | null;
  weightGroup: string | null;
  controlLevel: number;
  legalRef: string | null;
  sectionTitle: string | null;
  sectionKind: SectionKind;
  /** row = real table row; module = derived module-level item for register-only modules */
  kind: 'row' | 'module';
  extra: Record<string, string | number>;
  sortOrder: number;
}

/** `input` marks a workpaper column the auditor fills per item (answer, evidence, sample, test result…); `options` = a fixed list (from the file's data validation). */
export interface ParsedColumn { key: string; label: string; section: string | null; input?: boolean; options?: string[] }

export interface ParsedModule {
  code: string;
  title: string;
  purpose: string | null;
  sources: string | null;
  procedure: string | null;
  legalBasis: string | null;
  riskNote: string | null;
  crossRefs: string | null;
  columns: ParsedColumn[];
  items: ParsedItem[];
  sortOrder: number;
  stats: { tables: number; samples: number; blank: number; rowItems: number; derivedItems: number };
}

export interface ParsedSet {
  key: 'ACCOUNTING' | 'TAX_AUDIT' | 'SOCIAL_SECURITY' | 'INTERNAL_AUDIT' | 'OPERATIONAL_AUDIT';
  name: string;
  suggestedFor: 'ACCOUNTING' | 'AUDIT' | 'INSURANCE' | 'TAX' | 'OTHER';
  params: Record<string, unknown>;
  sourceFile: string | null;
  modules: ParsedModule[];
  warnings: string[];
}

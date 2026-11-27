// Persian text helpers: digit conversion and Arabic→Persian letter normalization.
const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

/** Convert Persian/Arabic-Indic digits to ASCII digits. */
export function toEnDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
}

/** Convert ASCII digits to Persian digits (for UI display). */
export function toFaDigits(v: string | number): string {
  return String(v).replace(/[0-9]/g, (d) => FA[Number(d)]);
}

/** Normalize Arabic ي/ك (and ى) to Persian ی/ک. Used for search and import. */
export function normalizeFa(s: string): string {
  return s.replace(/ي/g, 'ی').replace(/ى/g, 'ی').replace(/ك/g, 'ک');
}

/** Search key: normalized letters, ASCII digits, collapsed whitespace, no ZWNJ, lower-cased. */
export function searchKey(s: string): string {
  return toEnDigits(normalizeFa(s)).replace(/‌/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

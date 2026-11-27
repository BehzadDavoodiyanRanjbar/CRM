// Risk scoring rules read from the reference files — NOT legal rules; bands are editable parameters.
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type RiskMethod = 'SS125' | 'TAX100';

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = { LOW: 'کم', MEDIUM: 'متوسط', HIGH: 'بالا', CRITICAL: 'بحرانی' };
// Four-level equivalents (file 4 RISK-033, column «معادل چهارسطحی»).
export const FOUR_LEVEL_LABELS: Record<RiskLevel, string> = { LOW: 'پایین', MEDIUM: 'متوسط', HIGH: 'بالا', CRITICAL: 'بسیار بالا' };
// Required action per level (file 4 RISK-033, column «اقدام لازم»).
export const TAX_RISK_ACTIONS: Record<RiskLevel, string> = {
  LOW: 'پایش',
  MEDIUM: 'رسیدگی نمونه‌ای',
  HIGH: 'رسیدگی ۱۰۰٪ و بررسی مدیر',
  CRITICAL: 'ارجاع فوری به مدیر/وکیل مالیاتی',
};

// File 2 (Params C42:C44): "internal methodology, changeable": ≤12 low, ≤36 medium, ≤75 high, else critical.
export const SS_BANDS = { low: 12, medium: 36, high: 75 };
// File 4 (RISK-003 G / RISK-033): 0–20 low, 21–50 medium, 51–75 high, 76–100 critical.
export const TAX_BANDS = { low: 20, medium: 50, high: 75 };

export interface Bands { low: number; medium: number; high: number }

const inScale = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;

/** Returns null unless all three factors are integers 1..5. */
export function riskScore(method: RiskMethod, p: number | null | undefined, i: number | null | undefined, l: number | null | undefined): number | null {
  if (!inScale(p) || !inScale(i) || !inScale(l)) return null;
  const raw = p * i * l; // 1..125
  // File 4: ROUND(P·I·L/125·100, 0). raw·100/125 = raw·4/5 never ends in .5, so plain rounding is exact.
  return method === 'SS125' ? raw : Math.round((raw * 4) / 5);
}

export function riskLevel(score: number | null, bands: Bands): RiskLevel | null {
  if (score == null) return null;
  if (score <= bands.low) return 'LOW';
  if (score <= bands.medium) return 'MEDIUM';
  if (score <= bands.high) return 'HIGH';
  return 'CRITICAL';
}

export function defaultBands(method: RiskMethod): Bands {
  return method === 'SS125' ? SS_BANDS : TAX_BANDS;
}

export function scoreItem(method: RiskMethod, p: number | null | undefined, i: number | null | undefined, l: number | null | undefined, bands?: Bands) {
  const score = riskScore(method, p, i, l);
  return { score, level: riskLevel(score, bands ?? defaultBands(method)) };
}

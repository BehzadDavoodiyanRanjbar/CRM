import { describe, it, expect } from 'vitest';
import { addDaysJalali, compareJalali, diffDaysJalali, normalizeJalali, parseJalali, todayJalali } from '@/lib/jalali';
import { normalizeFa, searchKey, toEnDigits, toFaDigits } from '@/lib/text';

describe('Jalali dates', () => {
  it('parses ASCII and Persian digits, rejects invalid dates', async () => {
    expect(parseJalali('1403/02/05')).toEqual({ y: 1403, m: 2, d: 5 });
    expect(parseJalali('۱۴۰۳/۰۲/۰۵')).toEqual({ y: 1403, m: 2, d: 5 });
    expect(parseJalali('1403-2-5')).toEqual({ y: 1403, m: 2, d: 5 });
    expect(parseJalali('1403/13/01')).toBeNull();
    expect(parseJalali('1403/07/31')).toBeNull(); // Mehr has 30 days
    expect(parseJalali('1404/12/30')).toBeNull(); // 1404 is not a leap year
    expect(parseJalali('1403/12/30')).not.toBeNull(); // 1403 is a leap year
    expect(parseJalali('abc')).toBeNull(); expect(parseJalali('')).toBeNull(); expect(parseJalali(null)).toBeNull();
  });
  it('normalizes to canonical form', async () => {
    expect(normalizeJalali('۱۴۰۳/۲/۵')).toBe('1403/02/05');
  });
  it('adds days across months and years', async () => {
    expect(addDaysJalali('1405/07/13', 0)).toBe('1405/07/13');
    expect(addDaysJalali('1405/06/31', 1)).toBe('1405/07/01');
    expect(addDaysJalali('1405/12/29', 1)).toBe('1406/01/01');
    expect(addDaysJalali('1403/12/29', 1)).toBe('1403/12/30'); // leap year
    expect(addDaysJalali('1405/07/13', 29)).toBe('1405/08/12');
    expect(addDaysJalali('1405/07/13', -13)).toBe('1405/06/31'); // Shahrivar has 31 days
    expect(addDaysJalali('bad', 1)).toBeNull();
  });
  it('compares and diffs', async () => {
    expect(compareJalali('1405/07/19', '1405/07/20')).toBeLessThan(0);
    expect(compareJalali('1405/07/20', '1405/07/20')).toBe(0);
    expect(diffDaysJalali('1405/07/15', '1405/07/20')).toBe(5);
  });
  it('today in Asia/Tehran (21 March 2026 is 1 Farvardin 1405, Nowruz)', async () => {
    expect(todayJalali(new Date('2026-03-21T12:00:00Z'))).toBe('1405/01/01');
    // 20:45 UTC on 20 March = 00:15 Tehran on 21 March → already 1405/01/01
    expect(todayJalali(new Date('2026-03-20T20:45:00Z'))).toBe('1405/01/01');
    expect(todayJalali(new Date('2026-03-20T12:00:00Z'))).toBe('1404/12/29');
  });
});

describe('Persian text helpers', () => {
  it('digit conversion', async () => {
    expect(toEnDigits('۱۲۳٤٥٦')).toBe('123456');
    expect(toFaDigits(1403)).toBe('۱۴۰۳');
  });
  it('normalizes Arabic ي/ك to Persian ی/ک', async () => {
    expect(normalizeFa('علي كريمي')).toBe('علی کریمی');
  });
  it('search key matches across variants and ZWNJ', async () => {
    expect(searchKey('مالیات  حقوق')).toBe(searchKey('ماليات حقوق'));
    expect(searchKey('کارشناس‌ها')).toBe(searchKey('کارشناس ها'));
    expect(searchKey('۱۴۰۳')).toBe('1403');
  });
});

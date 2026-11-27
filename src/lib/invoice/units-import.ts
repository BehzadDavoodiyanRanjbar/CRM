import { toEnDigits } from '../text';
/** تبدیل متن (چسباندن از اکسل، CSV یا TSV) به فهرست «کد ← عنوان». سطرهای نامعتبر و سرتیتر نادیده گرفته و گزارش می‌شوند. */
export interface UnitRow { code: string; title: string }
export function parseUnitsText(text: string): { rows: UnitRow[]; skipped: string[] } {
  const rows = new Map<string, string>(); const skipped: string[] = [];
  for (const raw of String(text ?? '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const m = /^"?([0-9۰-۹٠-٩]+)"?\s*(?:[\t,;،]|\s)\s*"?(.+?)"?\s*$/.exec(line);
    if (!m) { if (!/^[^0-9۰-۹٠-٩]*$/.test(line.slice(0, 12))) skipped.push(line.slice(0, 80)); continue; } // سرتیتر (بدون عدد) بی‌صدا رد می‌شود
    const code = toEnDigits(m[1]); const title = m[2].replace(/\s+/g, ' ').trim();
    if (!/^\d{1,8}$/.test(code) || !title || title.length > 200) { skipped.push(line.slice(0, 80)); continue; }
    rows.set(code, title);
  }
  return { rows: [...rows].map(([code, title]) => ({ code, title })), skipped };
}

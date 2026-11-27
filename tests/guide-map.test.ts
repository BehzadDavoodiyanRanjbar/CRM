import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { guideHref, GUIDE_ROUTES } from '../src/lib/guide-map';

describe('guide-map', () => {
  it('صفحه‌های اصلی به بخش خودشان می‌روند', () => {
    expect(guideHref('/invoices')).toBe('/guide/index.html#invoices');
    expect(guideHref('/invoices/new')).toBe('/guide/index.html#invoice-new');
    expect(guideHref('/invoices/logs')).toBe('/guide/index.html#invoices');
    expect(guideHref('/dashboard')).toBe('/guide/index.html#dashboard');
    expect(guideHref('/contracts')).toBe('/guide/index.html#contracts');
    expect(guideHref('/admin/tax')).toBe('/guide/index.html#tax-settings');
    expect(guideHref('/customers/abc-123')).toBe('/guide/index.html#customer');
  });
  it('مسیر ناشناخته به ابتدای راهنما می‌رود', () => {
    expect(guideHref('/zzz/unknown')).toBe('/guide/index.html');
  });
  it('هر شناسه‌ی بخش در راهنمای منتشرشده وجود دارد', () => {
    const html = fs.readFileSync('public/guide/index.html', 'utf8');
    for (const [, id] of GUIDE_ROUTES) expect(html).toContain(`id="${id}"`);
  });
  it('همه‌ی تصویرهای راهنما موجودند', () => {
    const html = fs.readFileSync('public/guide/index.html', 'utf8');
    const imgs = [...html.matchAll(/src="(img\/[^"]+)"/g)].map((m) => m[1]);
    expect(imgs.length).toBeGreaterThan(50);
    for (const i of imgs) expect(fs.existsSync(`public/guide/${i}`), i).toBe(true);
  });
});

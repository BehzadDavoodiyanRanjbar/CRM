import { beforeAll, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { makeWorld, type World } from './helpers/world';
import { createReconRun, deleteReconRun, listReconRuns, reconRunResult } from '@/lib/dal/recon';
import { buildReconTemplate, buildReconWorkbook } from '@/lib/recon/export';
import { DalError } from '@/lib/dal/core';

vi.mock('server-only', () => ({}));
process.env.SESSION_SECRET = 'x'.repeat(48); process.env.MAIL_AUTOFLUSH = '0';
let w: World;
const err = async (fn: () => unknown) => { try { await fn(); } catch (e) { return (e as DalError).code; } return 'OK'; };
beforeAll(async () => { w = await makeWorld(); }, 180000);

async function xlsx(headers: string[], rows: (string | number)[][]) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('r'); ws.addRow(headers); rows.forEach((r) => ws.addRow(r)); return Buffer.from(await wb.xlsx.writeBuffer());
}
const H_MOODIAN = ['شماره منحصر به فرد مالیاتی', 'شماره صورتحساب', 'تاریخ صدور', 'شناسه ملی خریدار', 'نام خریدار', 'مبلغ قبل از مالیات', 'مالیات بر ارزش افزوده', 'وضعیت'];
const H_ACC = ['شماره فاکتور', 'تاریخ', 'کد ملی', 'نام مشتری', 'مبلغ', 'مالیات'];

describe('recon DAL', () => {
  it('imports, reconciles, isolates tenants, exports and deletes', async () => {
    const { a, b } = w;
    const moodian = await xlsx(H_MOODIAN, [['T1', '1001', '1405/04/10', '1111111111', 'الف', 1_000_000, 100_000, 'تأیید شده'], ['T2', '1002', '1405/04/11', '2222222222', 'ب', 2_000_000, 200_000, 'تأیید شده'], ['T3', '1003', '1405/04/12', '3333333333', 'ج', 300_000, 30_000, 'تأیید شده']]);
    const acc = await xlsx(H_ACC, [['1001', '1405/04/10', '1111111111', 'الف', 1_100_000, 100_000], ['1002', '1405/04/11', '2222222222', 'ب', 2_500_000, 200_000]]);
    expect(await err(() => createReconRun(a.staff2, a.projectId, { year: 1405, quarter: 2 }, [{ dataset: 'MOODIAN_SALES', name: 'm.xlsx', bytes: moodian }]))).toBe('FORBIDDEN'); // پروژه‌ی تیم دیگر
    expect(await err(() => createReconRun(a.manager, a.projectId, { year: 1405, quarter: 5 }, [{ dataset: 'MOODIAN_SALES', name: 'm.xlsx', bytes: moodian }]))).toBe('INVALID');
    expect(await err(() => createReconRun(a.manager, a.projectId, { year: 1405, quarter: 2 }, []))).toBe('INVALID');
    const bad = await xlsx(['الف'], [['1']]);
    expect(await err(() => createReconRun(a.manager, a.projectId, { year: 1405, quarter: 2 }, [{ dataset: 'ACC_SALES', name: 'bad.xlsx', bytes: bad }]))).toBe('INVALID');
    const run = await createReconRun(a.manager, a.projectId, { year: 1405, quarter: 2, title: 'آزمون' }, [{ dataset: 'MOODIAN_SALES', name: 'm.xlsx', bytes: moodian }, { dataset: 'ACC_SALES', name: 'a.xlsx', bytes: acc }]);
    expect(run.files.map((f) => f.rows)).toEqual([3, 2]);
    const res = await reconRunResult(a.manager, a.projectId, run.id);
    expect(res.result.sales.matched).toHaveLength(1);          // فاکتور ۱ (مبلغ کل برابر)
    expect(res.result.sales.diff).toHaveLength(1);             // فاکتور ۲: مبلغ متفاوت
    expect(res.result.sales.onlyA.map((x) => x.invoiceNo)).toEqual(['1003']);
    expect((await listReconRuns(a.manager, a.projectId)).map((r) => r.id)).toEqual([run.id]);
    // سایر موسسه‌ها نمی‌بینند
    expect(await err(() => reconRunResult(b.manager, a.projectId, run.id))).toBe('NOT_FOUND');
    expect(await err(() => listReconRuns(b.manager, a.projectId))).toBe('NOT_FOUND');
    expect(await err(() => deleteReconRun(b.manager, a.projectId, run.id))).toBe('NOT_FOUND');
    // خروجی اکسل
    const buf = await buildReconWorkbook({ title: res.title, customer: res.customer, files: res.files }, res.result);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((s) => s.name)).toEqual(expect.arrayContaining(['خلاصه', 'فروش - مغایرت‌ها', 'فروش - فقط مودیان', 'خرید - مطابق', 'طرف حساب‌ها']));
    expect(wb.getWorksheet('فروش - فقط مودیان')!.rowCount).toBe(2);
    const t = new ExcelJS.Workbook(); await t.xlsx.load((await buildReconTemplate()) as unknown as ExcelJS.Buffer); expect(t.worksheets).toHaveLength(2);
    await deleteReconRun(a.manager, a.projectId, run.id);
    expect(await listReconRuns(a.manager, a.projectId)).toEqual([]);
  });
});

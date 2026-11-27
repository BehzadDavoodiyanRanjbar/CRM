/** ساخت JSON صورتحساب برای مؤدیان — بخش ۸. فیلدهای تهی حذف می‌شوند؛ نرمال‌سازی نهایی (fullInvoice) همه‌ی کلیدهای مجاز را با null می‌آورد. */
import { calcItem, calcTotals } from './calc';
import { innoOf, issueMs, taxId } from './taxid';
import type { InvoiceInput, Party, Seller } from './types';

const clean = <T extends Record<string, unknown>>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '')) as Partial<T>;
const n6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** فیلدهای هدر در مدل رسمی SDK (۰٫۰٫۵۸، ۵۷ فیلد؛ با javap از jar تأیید شد)؛ همه‌ی آن‌ها همیشه در JSON و در متن امضا حاضرند (null = «#»). */
export const H_FIELDS = ['indati2m', 'indatim', 'inty', 'ft', 'inno', 'irtaxid', 'scln', 'setm', 'tins', 'cap', 'bid', 'insp', 'tvop', 'bpc', 'tax17', 'taxid', 'inp', 'scc', 'ins', 'billid', 'tprdis', 'tdis', 'tadis', 'tvam', 'todam', 'tbill', 'tob', 'tinb', 'sbc', 'bbc', 'bpn', 'crn', 'cdcn', 'lno', 'lrno', 'ocu', 'oci', 'dco', 'dci', 'tid', 'rid', 'lt', 'cno', 'did', 'sg', 'asn', 'asd', 'in', 'an', 'insr', 'nti1', 'nti2', 'cdcd', 'tonw', 'torv', 'tocv', 'tinc'];

export const B_FIELDS = ['sstid', 'sstt', 'mu', 'am', 'fee', 'cfee', 'cut', 'exr', 'prdis', 'dis', 'adis', 'vra', 'vam', 'odt', 'odr', 'odam', 'olt', 'olr', 'olam', 'consfee', 'spro', 'bros', 'tcpbs', 'cop', 'bsrn', 'vop', 'tsstam', 'nw', 'ssrv', 'sscv', 'cui', 'hs', 'cpr', 'sovat', 'vba'];
export const P_FIELDS = ['iinn', 'acn', 'trmn', 'trn', 'pcn', 'pid', 'vatpid', 'vatbid', 'pdt', 'pv', 'pmt'];
const HEADER_EXTRA = ['crn', 'billid', 'ft', 'bpn', 'tinc', 'lno', 'lrno', 'ocu', 'oci', 'dco', 'dci', 'tid', 'rid', 'lt', 'cno', 'did', 'sg', 'asn', 'asd', 'in', 'an', 'tax17', 'indati2m', 'insr', 'nti1', 'nti2', 'cdcd', 'tonw', 'torv', 'tocv', 'tinc'];

export interface BuiltInvoice { taxid: string; header: Record<string, unknown>; body: Record<string, unknown>[]; payments: unknown[] | null }

export function buildInvoiceJson(inv: InvoiceInput, o: { seller: Seller; buyer?: Party | null }): BuiltInvoice {
  const calcs = inv.items.map((it) => calcItem(inv.inp, it)); const t = calcTotals(calcs); const ex = inv.extra ?? {};
  const tid = taxId(o.seller.taxMemoryId, inv.dateGregorian, inv.serialNo, inv.timeHM);
  const head: Record<string, unknown> = {
    taxid: tid, indatim: issueMs(inv.dateGregorian, inv.timeHM), inty: inv.inty, inno: innoOf(inv.serialNo),
    irtaxid: inv.ins >= 2 ? String(ex.refTaxId ?? '') : null, inp: inv.ins === 3 ? null : inv.inp, ins: inv.ins,
    tins: o.seller.economicCode, sbc: o.seller.branchCode ?? null,
  };
  const b = o.buyer;
  if (inv.ins === 1 && inv.inty === 1 && inv.inp !== 11) {
    const tob = Number(ex.tob ?? b?.personType ?? 0) || null;
    Object.assign(head, { tob, tinb: String(ex.tinb ?? b?.economicCode ?? b?.nationalId ?? '') || null, bid: tob === 2 || tob === 3 ? null : String(ex.bid ?? b?.nationalId ?? '') || null, bpc: String(ex.bpc ?? b?.postalCode ?? '') || null, bbc: String(ex.bbc ?? b?.branchCode ?? '') || null, bpn: String(ex.bpn ?? b?.passportNo ?? '') || null });
  }
  if (inv.ins !== 3) {
    Object.assign(head, { tprdis: t.tprdis, tdis: t.tdis, tadis: t.tadis, tvam: t.tvam, todam: t.todam, tbill: t.tbill, setm: inv.setm });
    if (inv.setm === 3) Object.assign(head, { cap: inv.cap ?? null, insp: inv.insp ?? null });
  }
  for (const k of HEADER_EXTRA) if (ex[k] !== undefined && ex[k] !== null && ex[k] !== '') head[k] = ex[k];
  if (inv.inp === 2) head.torv = 0;
  if (ex.indati2m) { head.indati2m = ex.indati2m; head.insr = 1; }
  const body = inv.ins === 3 ? [] : inv.items.map((it, i) => clean({
    sstid: String(it.sstid), sstt: it.sstt, am: it.am, mu: it.mu ?? null,
    fee: inv.inp === 2 ? null : it.fee, cut: it.extra?.cut, cfee: it.extra?.cfee, exr: it.extra?.exr, cpr: it.extra?.cpr, sovat: it.extra?.sovat, nw: it.extra?.nw, cui: it.extra?.cui, vba: it.extra?.vba,
    prdis: calcs[i].prdis, dis: calcs[i].dis, adis: calcs[i].adis, vra: it.vra, vam: calcs[i].vam, odt: it.odt, odr: it.odr, odam: calcs[i].odam || null, olt: it.olt, olr: it.olr, olam: calcs[i].olam || null, tsstam: calcs[i].tsstam,
  }));
  const payments = inv.ins === 3 ? [] : (inv.payments ?? []).map((p) => clean({ iinn: p.iinn || null, acn: p.acn || null, trmn: p.trmn || null, trn: p.trn || null, pcn: p.pcn || null, pid: p.pid || null, pdt: issueMs(p.dateGregorian, p.timeHM), pv: p.pv, pmt: p.pmt }));
  return { taxid: tid, header: clean(head), body: body as Record<string, unknown>[], payments };
}

/** نرمال‌سازی نهایی پیش از امضا: همه‌ی کلیدهای مجاز حاضر باشند (null برای نبودن)، اعداد حداکثر ۶ رقم اعشار. */
export function fullInvoice(b: BuiltInvoice) {
  const fill = (src: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map((k) => { const v = src[k]; return [k, v === undefined || v === '' ? null : typeof v === 'number' ? n6(v) : v]; }));
  return { header: fill(b.header, H_FIELDS), body: b.body.map((r) => fill(r, B_FIELDS)), payments: b.payments && b.payments.length ? b.payments.map((r) => fill(r as Record<string, unknown>, P_FIELDS)) : [], extension: null };
}

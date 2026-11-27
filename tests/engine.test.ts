import { describe, it, expect, beforeAll } from 'vitest';
import ExcelJS from 'exceljs';
import { parseReferenceDir, type ParsedSet } from '@/lib/import';
import type { EItem, ESection, TplSet } from '@/lib/engine/types';
import { buildSnapshot, cloneChecklist, emptyChecklist, suggestSetKey } from '@/lib/engine/build';
import { addItem, addSection, deleteItem, deleteSection, EngineError, moveItem, renameSection, reorderItems, reorderSections, setOutOfContract, updateItem } from '@/lib/engine/edit';
import { assign, inboxFor, publish, selectItems, suggestByRole, unpublish } from '@/lib/engine/assign';
import { applyExecutionUpdate, approve, revokeApproval, type Actor } from '@/lib/engine/execute';
import { aggregate, dashboard, evaluateAll } from '@/lib/engine/evaluate';
import { nextVersion, templateFromChecklist, templateVisibleTo } from '@/lib/engine/template';
import { buildChecklistWorkbook } from '@/lib/engine/export';
import { ACTIONS, can, canApprove, canBuildChecklist, canViewProject, type Membership, type Role } from '@/lib/permissions';
import { DEFAULT_WEIGHTS } from '@/lib/rules/constants';

let tplSets: TplSet[];
let seq = 0;
const mk = () => `id${++seq}`;

function toTpl(s: ParsedSet): TplSet {
  return {
    key: s.key, name: s.name, params: s.params,
    modules: s.modules.map((m) => ({
      code: m.code, title: m.title,
      items: m.items.map((it, n) => ({ ...it, id: `${s.key}:${m.code}:${n}`, extra: { ...it.extra } })),
    })),
  };
}

beforeAll(async () => { tplSets = (await parseReferenceDir('reference')).map(toTpl); });

const STAFF: Actor = { userId: 'u-staff', role: 'STAFF' };
const SUP: Actor = { userId: 'u-sup', role: 'SUPERVISOR' };
const MGR: Actor = { userId: 'u-mgr', role: 'FIRM_MANAGER' };
const TODAY = '1403/02/20';
const START = '1403/02/01';

function taxDraft() {
  return buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'TAX-001' }, { setKey: 'TAX_AUDIT', moduleCode: 'TAX-002' }], mk);
}

describe('snapshot from templates (3a, 3b)', () => {
  it('suggests the set by dossier type', async () => {
    expect(suggestSetKey('TAX')).toBe('TAX_AUDIT');
    expect(suggestSetKey('INSURANCE')).toBe('SOCIAL_SECURITY');
    expect(suggestSetKey('ACCOUNTING')).toBe('ACCOUNTING');
    expect(suggestSetKey('AUDIT')).toBe('INTERNAL_AUDIT');
    expect(suggestSetKey('OTHER')).toBeNull();
  });
  it('copies whole modules as unpublished, unassigned drafts, one section per module', async () => {
    const d = taxDraft();
    expect(d.sections.map((s) => s.sourceCode)).toEqual(['TAX_AUDIT/TAX-001', 'TAX_AUDIT/TAX-002']);
    const tax001 = tplSets.find((s) => s.key === 'TAX_AUDIT')!.modules.find((m) => m.code === 'TAX-001')!.items.length;
    const tax002 = tplSets.find((s) => s.key === 'TAX_AUDIT')!.modules.find((m) => m.code === 'TAX-002')!.items.length;
    expect(d.items.length).toBe(tax001 + tax002);
    expect(d.items.every((i) => !i.published && i.assigneeId === null && i.status === 'NOT_DONE' && i.progress === 0)).toBe(true);
    expect(d.items.every((i) => i.riskMethod === 'TAX100')).toBe(true);
    expect(new Set(d.items.map((i) => i.id)).size).toBe(d.items.length);
  });
  it('is a snapshot: editing the template afterwards never changes an existing checklist', async () => {
    const d = taxDraft();
    const before = JSON.stringify(d);
    const tpl = tplSets.find((s) => s.key === 'TAX_AUDIT')!;
    const saved = tpl.modules[0].items[0].title;
    tpl.modules[0].items[0].title = 'CHANGED';
    tpl.modules[0].items[0].extra._x = 'CHANGED';
    expect(JSON.stringify(d)).toBe(before);
    tpl.modules[0].items[0].title = saved; delete tpl.modules[0].items[0].extra._x;
  });
  it('excludes reference-kind sections by default, includes them on request, honours explicit item ids', async () => {
    const mod = tplSets.find((s) => s.key === 'TAX_AUDIT')!.modules.find((m) => m.code === 'RISK-033')!;
    const refCount = mod.items.filter((i) => i.sectionKind === 'reference').length;
    expect(refCount).toBeGreaterThan(0);
    const dflt = buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'RISK-033' }], mk);
    expect(dflt.items.length).toBe(mod.items.length - refCount);
    const all = buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'RISK-033', includeReference: true }], mk);
    expect(all.items.length).toBe(mod.items.length);
    const one = buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'RISK-033', itemIds: [mod.items[0].id] }], mk);
    expect(one.items.length).toBe(1);
  });
  it('never copies a template item twice and merges repeated picks of one module', async () => {
    const d = buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'TAX-002' }, { setKey: 'TAX_AUDIT', moduleCode: 'TAX-002' }], mk);
    expect(d.sections.length).toBe(1);
    expect(d.items.length).toBe(tplSets.find((s) => s.key === 'TAX_AUDIT')!.modules.find((m) => m.code === 'TAX-002')!.items.length);
  });
  it('mixes modules from different sets; accounting items keep role/priority/day/level/group', async () => {
    const d = buildSnapshot(tplSets, [{ setKey: 'ACCOUNTING', moduleCode: 'A01' }, { setKey: 'SOCIAL_SECURITY', moduleCode: 'INS-003' }], mk);
    const a = d.items.find((i) => i.code === 'A01-01')!;
    expect([a.role, a.priority, a.plannedDay, a.controlLevel, a.weightGroup]).toEqual(['مدیر پروژه', 'فوری', 1, 2, 'گزارش مدیریت و تحویل']);
    expect(a.riskMethod).toBeNull();
    expect(d.items.filter((i) => i.riskMethod === 'SS125').length).toBeGreaterThan(0);
  });
  it('unknown module → error', async () => {
    expect(() => buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'NOPE' }], mk)).toThrow();
  });
});

describe('clone previous year (3a)', () => {
  it('keeps structure and planning, resets execution, drops overrides/assignees/publication', async () => {
    const d = taxDraft();
    let items = d.items;
    items = updateItem(items, items[0].id, { plannedDay: 5, plannedDateOverride: '1403/03/03', controlLevel: 3 });
    items = assign(items, { itemIds: [items[0].id, items[1].id] }, 'u-staff', ['u-staff']).items;
    items = publish(items).items;
    items = items.map((i, n) => (n === 0 ? { ...i, status: 'DONE' as const, progress: 100, doneDate: '1403/02/05', docs: 'COMPLETE' as const, amountRial: 5, mismatch: 'MINOR' as const, supervisorApproval: 'APPROVED' as const, managerApproval: 'APPROVED' as const, correctiveAction: 'x', notes: 'y' } : i));
    items = setOutOfContract(items, items[2].id, true);
    const c = cloneChecklist({ sections: d.sections, items }, {}, mk);
    expect(c.sections.length).toBe(d.sections.length);
    expect(c.items.length).toBe(items.length);
    const c0 = c.items[0];
    expect([c0.plannedDay, c0.controlLevel, c0.title]).toEqual([5, 3, items[0].title]);
    expect([c0.plannedDateOverride, c0.assigneeId, c0.published, c0.status, c0.progress, c0.doneDate, c0.docs, c0.amountRial, c0.mismatch, c0.correctiveAction, c0.notes, c0.supervisorApproval, c0.managerApproval])
      .toEqual([null, null, false, 'NOT_DONE', 0, null, null, null, 'NONE', null, null, 'PENDING', 'PENDING']);
    expect(c.items[2].status).toBe('OUT_OF_CONTRACT'); // contract scope carries over
    expect(c.items.every((i) => !items.some((o) => o.id === i.id))).toBe(true);
    expect(c.items.every((i) => c.sections.some((s) => s.id === i.sectionId))).toBe(true);
    expect(cloneChecklist({ sections: d.sections, items }, { keepAssignees: true }, mk).items[1].assigneeId).toBe('u-staff');
  });
  it('from scratch gives one empty custom section', async () => {
    const e = emptyChecklist(mk);
    expect(e.sections.length).toBe(1); expect(e.items.length).toBe(0);
  });
});

describe('edit operations (3c)', () => {
  const base = () => { let d = emptyChecklist(mk); d = { ...d, sections: addSection(d.sections, 'بخش دوم', mk) }; return d; };
  it('add / update / delete items and sections with validation', async () => {
    const d = base(); const [s1, s2] = d.sections;
    let items = addItem([], s1.id, { title: ' بررسی قرارداد ', role: 'کارشناس مالیاتی', priority: 'بالا', controlLevel: 2, plannedDay: 3 }, mk);
    items = addItem(items, s1.id, { title: 'دوم' }, mk);
    expect(items[0].title).toBe('بررسی قرارداد'); expect(items.map((i) => i.sortOrder)).toEqual([0, 1]);
    items = updateItem(items, items[0].id, { weightGroup: 'مالیات', legalRef: 'ماده ۱۰۵', plannedDateOverride: '۱۴۰۳/۰۲/۱۰' });
    expect(items[0].plannedDateOverride).toBe('1403/02/10'); expect(items[0].legalRef).toBe('ماده ۱۰۵');
    expect(() => updateItem(items, items[0].id, { plannedDateOverride: '1403/13/40' })).toThrow();
    expect(() => updateItem(items, items[0].id, { controlLevel: 4 })).toThrow();
    expect(() => updateItem(items, items[0].id, { priority: 'خیلی' })).toThrow();
    expect(() => updateItem(items, items[0].id, { status: 'DONE' })).toThrow(); // execution fields are not planning fields
    expect(() => updateItem(items, 'nope', { title: 'x' })).toThrow(EngineError);
    expect(() => addItem(items, s1.id, { title: '  ' }, mk)).toThrow();
    items = deleteItem(items, items[0].id);
    expect(items.length).toBe(1); expect(items[0].sortOrder).toBe(0);
    const renamed = renameSection(d.sections, s2.id, 'نام جدید'); expect(renamed[1].title).toBe('نام جدید');
    expect(() => renameSection(d.sections, s2.id, ' ')).toThrow();
    const r = deleteSection(d.sections, items, s1.id);
    expect(r.items.length).toBe(0); expect(r.sections.map((s) => s.sortOrder)).toEqual([0]);
  });
  it('reorder items, sections and move across sections', async () => {
    const d = base(); const [s1, s2] = d.sections;
    let items = ['a', 'b', 'c'].reduce((acc, t) => addItem(acc, s1.id, { title: t }, mk), [] as EItem[]);
    const [a, b, c] = items;
    items = reorderItems(items, s1.id, [c.id, a.id, b.id]);
    expect(items.filter((i) => i.sectionId === s1.id).sort((x, y) => x.sortOrder - y.sortOrder).map((i) => i.title)).toEqual(['c', 'a', 'b']);
    expect(() => reorderItems(items, s1.id, [a.id, b.id])).toThrow();
    expect(() => reorderItems(items, s1.id, [a.id, a.id, b.id])).toThrow();
    items = moveItem(items, a.id, s2.id);
    expect(items.find((i) => i.id === a.id)!.sectionId).toBe(s2.id);
    expect(items.filter((i) => i.sectionId === s1.id).sort((x, y) => x.sortOrder - y.sortOrder).map((i) => i.sortOrder)).toEqual([0, 1]);
    const secs = reorderSections(d.sections, [s2.id, s1.id]);
    expect(secs.map((s) => s.title)).toEqual(['بخش دوم', 'عمومی']);
    expect(() => reorderSections(d.sections, [s1.id])).toThrow();
  });
  it('out of contract is a status and is reversible', async () => {
    const d = base(); let items = addItem([], d.sections[0].id, { title: 'x' }, mk);
    items = setOutOfContract(items, items[0].id, true); expect(items[0].status).toBe('OUT_OF_CONTRACT');
    items = setOutOfContract(items, items[0].id, false); expect(items[0].status).toBe('NOT_DONE');
  });
});

describe('assignment and publication (3e, 3g)', () => {
  it('assigns individually and in bulk by role or section; only team members', async () => {
    const d = buildSnapshot(tplSets, [{ setKey: 'ACCOUNTING', moduleCode: 'A01' }, { setKey: 'ACCOUNTING', moduleCode: 'A06' }], mk);
    const members = ['u1', 'u2', 'u3'];
    const role = d.items[0].role!;
    const byRole = assign(d.items, { role }, 'u1', members);
    expect(byRole.changed).toBe(d.items.filter((i) => i.role === role).length);
    expect(byRole.items.filter((i) => i.assigneeId === 'u1').every((i) => i.role === role)).toBe(true);
    const bySection = assign(byRole.items, { sectionId: d.sections[1].id, onlyUnassigned: true }, 'u2', members);
    expect(bySection.items.filter((i) => i.assigneeId === 'u2').every((i) => i.sectionId === d.sections[1].id && i.role !== role)).toBe(true);
    const one = assign(d.items, { itemIds: [d.items[3].id] }, 'u3', members);
    expect(one.changed).toBe(1);
    expect(() => assign(d.items, { role }, 'outsider', members)).toThrow(/عضو تیم/);
    expect(assign(byRole.items, { role }, 'u1', members).changed).toBe(0); // idempotent
    expect(assign(byRole.items, { role }, null, members).items.filter((i) => i.role === role).every((i) => i.assigneeId === null)).toBe(true);
    expect(selectItems(d.items, { role: 'ندارد' }).length).toBe(0);
  });
  it('suggests assignees from job roles', async () => {
    const d = buildSnapshot(tplSets, [{ setKey: 'ACCOUNTING', moduleCode: 'A01' }], mk);
    const roles = [...new Set(d.items.map((i) => i.role))];
    const sug = suggestByRole(d.items, [{ userId: 'u1', fullName: 'الف', jobRole: roles[0] }]);
    expect(sug[roles[0]!]).toBe('u1');
    expect(Object.values(sug).filter((v) => v === null).length).toBe(roles.length - 1);
  });
  it('only published items appear in the inbox; drafts stay hidden', async () => {
    const d = taxDraft();
    let items = assign(d.items, {}, 'u-staff', ['u-staff']).items;
    expect(inboxFor(items, 'u-staff').length).toBe(0); // drafts hidden
    const some = items.slice(0, 3).map((i) => i.id);
    const p = publish(items, some);
    expect(p.published).toBe(3); expect(inboxFor(p.items, 'u-staff').length).toBe(3);
    expect(inboxFor(p.items, 'someone-else').length).toBe(0);
    const un = unpublish(p.items, [some[0]]); expect(inboxFor(un, 'u-staff').length).toBe(2);
    const all = publish(p.items); expect(all.published).toBe(items.length - 3);
    items = d.items; // unassigned publish is reported
    expect(publish(items).unassigned).toBe(items.length);
  });
});

describe('execution and 3-level approval (4)', () => {
  const published = (o: Partial<EItem> = {}): EItem => {
    const d = emptyChecklist(mk);
    const it = addItem([], d.sections[0].id, { title: 't', controlLevel: 3, plannedDay: 1 }, mk)[0];
    return { ...it, assigneeId: 'u-staff', published: true, ...o };
  };
  it('workpaper inputs: saved only for the item\'s own columns, drop-downs enforced, empty clears, approvals reset, templates never keep answers', async () => {
    const defs = [{ k: 't0_C', l: 'پاسخ', o: ['بله', 'خیر'] }, { k: 't0_D', l: 'مدرک' }];
    const it = { ...published(), controlLevel: 2, extra: { _wp: JSON.stringify(defs) } };
    const a = applyExecutionUpdate(it, { wp: { t0_C: 'بله', t0_D: ' فاکتور ۱۲ ' } }, STAFF, TODAY);
    expect(a.extra['wp:t0_C']).toBe('بله');
    expect(a.extra['wp:t0_D']).toBe('فاکتور ۱۲');
    expect(a.extra._wp).toBe(it.extra._wp);
    expect(() => applyExecutionUpdate(it, { wp: { t0_C: 'شاید' } }, STAFF, TODAY)).toThrow(EngineError);
    expect(() => applyExecutionUpdate(it, { wp: { zzz: 'x' } }, STAFF, TODAY)).toThrow(EngineError);
    const cleared = applyExecutionUpdate(a, { wp: { t0_D: '' } }, STAFF, TODAY);
    expect('wp:t0_D' in cleared.extra).toBe(false);
    const approved = { ...a, status: 'DONE' as const, progress: 100, doneDate: TODAY, supervisorApproval: 'APPROVED' as const };
    expect(applyExecutionUpdate(approved, { wp: { t0_C: 'خیر' } }, STAFF, TODAY).supervisorApproval).toBe('PENDING');
    expect(applyExecutionUpdate(approved, { wp: { t0_C: 'بله' } }, STAFF, TODAY).supervisorApproval).toBe('APPROVED'); // unchanged value
    const secs: ESection[] = [{ id: 's', title: 'x', kind: 'question', sourceCode: null, sortOrder: 0 }];
    const t = templateFromChecklist(secs, [{ ...a, sectionId: 's' }], { name: 'n', key: 'k', visibility: 'FIRM', existingVersions: [] });
    const ex = t.set.modules[0].items[0].extra;
    expect(Object.keys(ex).some((k) => k.startsWith('wp:'))).toBe(false);
    expect(ex._wp).toBe(it.extra._wp); // the column definitions stay, answers do not
  });

  it('done ⇒ progress 100 and done date; leaving done clears the date; not done ⇒ 0', async () => {
    const a = applyExecutionUpdate(published(), { status: 'DONE', docs: 'COMPLETE' }, STAFF, TODAY);
    expect([a.progress, a.doneDate]).toEqual([100, TODAY]);
    const b = applyExecutionUpdate(a, { status: 'IN_PROGRESS' }, STAFF, TODAY);
    expect(b.doneDate).toBeNull();
    const c = applyExecutionUpdate({ ...published(), progress: 40, status: 'IN_PROGRESS' }, { status: 'NOT_DONE' }, STAFF, TODAY);
    expect(c.progress).toBe(0);
    expect(applyExecutionUpdate(published(), { status: 'DONE', doneDate: '۱۴۰۳/۰۲/۱۰' }, STAFF, TODAY).doneDate).toBe('1403/02/10');
  });
  it('staff restrictions: own published items only; cannot set out-of-contract; platform admin never', async () => {
    expect(() => applyExecutionUpdate(published({ assigneeId: 'other' }), { status: 'DONE' }, STAFF, TODAY)).toThrow();
    expect(() => applyExecutionUpdate(published({ published: false }), { status: 'DONE' }, STAFF, TODAY)).toThrow();
    expect(() => applyExecutionUpdate(published(), { status: 'OUT_OF_CONTRACT' }, STAFF, TODAY)).toThrow();
    expect(() => applyExecutionUpdate(published({ status: 'OUT_OF_CONTRACT' }), { status: 'DONE' }, STAFF, TODAY)).toThrow();
    expect(applyExecutionUpdate(published(), { status: 'OUT_OF_CONTRACT' }, SUP, TODAY).status).toBe('OUT_OF_CONTRACT');
    expect(() => applyExecutionUpdate(published(), { status: 'DONE' }, { userId: 'p', role: 'PLATFORM_ADMIN' }, TODAY)).toThrow();
  });
  it('validates input: progress range, amount, unknown fields', async () => {
    expect(() => applyExecutionUpdate(published(), { progress: 101 }, STAFF, TODAY)).toThrow();
    expect(() => applyExecutionUpdate(published(), { amountRial: -1 }, STAFF, TODAY)).toThrow();
    expect(() => applyExecutionUpdate(published(), { controlLevel: 1 }, STAFF, TODAY)).toThrow();
    expect(applyExecutionUpdate(published(), { mismatch: 'MAJOR', amountRial: 20000000, correctiveAction: ' ثبت سند اصلاحی ' }, STAFF, TODAY))
      .toMatchObject({ mismatch: 'MAJOR', amountRial: 20000000, correctiveAction: 'ثبت سند اصلاحی' });
  });
  it('approval rules: done only, level gates, supervisor before manager, roles', async () => {
    let it = published();
    expect(() => approve(it, 'SUPERVISOR', SUP)).toThrow(/انجام‌شده/);
    it = applyExecutionUpdate(it, { status: 'DONE' }, STAFF, TODAY);
    expect(() => approve(it, 'SUPERVISOR', STAFF)).toThrow();
    expect(() => approve(it, 'MANAGER', MGR)).toThrow(/سرپرست/); // supervisor first
    expect(() => approve(it, 'MANAGER', SUP)).toThrow();
    expect(() => approve({ ...it, published: false }, 'SUPERVISOR', SUP)).toThrow();
    const s = approve(it, 'SUPERVISOR', SUP); expect(s.supervisorApproval).toBe('APPROVED');
    expect(approve(s, 'SUPERVISOR', SUP)).toBe(s); // idempotent
    const m = approve(s, 'MANAGER', MGR); expect(m.managerApproval).toBe('APPROVED');
    expect(() => approve({ ...it, controlLevel: 1 }, 'SUPERVISOR', SUP)).toThrow(/سطح کنترل ۱/);
    expect(() => approve({ ...it, controlLevel: 2, supervisorApproval: 'APPROVED' }, 'MANAGER', MGR)).toThrow(/سطح ۳/);
    expect(approve(it, 'SUPERVISOR', MGR).supervisorApproval).toBe('APPROVED'); // manager may also sign level 2
  });
  it('a real change to an approved item resets approvals; a note change does not', async () => {
    let it = applyExecutionUpdate(published(), { status: 'DONE', docs: 'COMPLETE' }, STAFF, TODAY);
    it = approve(approve(it, 'SUPERVISOR', SUP), 'MANAGER', MGR);
    const noteOnly = applyExecutionUpdate(it, { notes: 'یادداشت' }, STAFF, TODAY);
    expect([noteOnly.supervisorApproval, noteOnly.managerApproval]).toEqual(['APPROVED', 'APPROVED']);
    const same = applyExecutionUpdate(it, { docs: 'COMPLETE' }, STAFF, TODAY); // no actual change
    expect(same.supervisorApproval).toBe('APPROVED');
    const changed = applyExecutionUpdate(it, { amountRial: 99 }, STAFF, TODAY);
    expect([changed.supervisorApproval, changed.managerApproval]).toEqual(['PENDING', 'PENDING']);
  });
  it('revoking the supervisor approval also revokes the manager approval', async () => {
    let it = applyExecutionUpdate(published(), { status: 'DONE' }, STAFF, TODAY);
    it = approve(approve(it, 'SUPERVISOR', SUP), 'MANAGER', MGR);
    expect(revokeApproval(it, 'MANAGER', MGR)).toMatchObject({ supervisorApproval: 'APPROVED', managerApproval: 'PENDING' });
    expect(revokeApproval(it, 'SUPERVISOR', SUP)).toMatchObject({ supervisorApproval: 'PENDING', managerApproval: 'PENDING' });
    expect(() => revokeApproval(it, 'MANAGER', SUP)).toThrow();
  });
});

describe('evaluation, dashboard, risk, template save, export', () => {
  const mkItem = (o: Partial<EItem>): EItem => ({
    ...addItem([], 's', { title: 't' }, mk)[0], published: true, assigneeId: 'u1', ...o,
  });
  it('planned dates come from project start; overdue at the boundary; drafts are excluded from progress', async () => {
    const items = [
      mkItem({ plannedDay: 1 }), // 1403/02/01 → overdue on 02/20
      mkItem({ plannedDay: 20 }), // 1403/02/20 = today → not overdue
      mkItem({ plannedDay: 21 }),
      mkItem({ plannedDay: 1, status: 'DONE', progress: 100, supervisorApproval: 'APPROVED', controlLevel: 2 }),
      mkItem({ plannedDay: 1, published: false }), // draft
    ];
    const ev = evaluateAll(items, START, TODAY);
    expect(ev.map((e) => e.finalStatus)).toEqual(['OVERDUE', 'NOT_DONE', 'NOT_DONE', 'DONE', 'OVERDUE']);
    expect(ev[1].plannedDate).toBe('1403/02/20'); expect(ev[0].lateDays).toBe(19);
    const d = dashboard(ev);
    expect(d.total).toBe(4); expect(d.done).toBe(1); expect(d.physical).toBe(0.25); expect(d.overdue).toBe(1); expect(d.draft).toBe(1);
    expect(d.approvedProgress).toBe(0.25);
  });
  it('risk scoring per method on evaluated items', async () => {
    const items = [
      mkItem({ riskMethod: 'TAX100', riskP: 5, riskI: 5, riskL: 5, title: 'a' }),
      mkItem({ riskMethod: 'SS125', riskP: 2, riskI: 3, riskL: 4, title: 'b' }),
      mkItem({ riskMethod: 'TAX100', riskP: 1, riskI: 1, riskL: null, title: 'c' }),
    ];
    const d = dashboard(evaluateAll(items, START, TODAY));
    expect(d.risk.counts).toEqual({ LOW: 0, MEDIUM: 1, HIGH: 0, CRITICAL: 1 });
    expect(d.risk.top.map((t) => [t.title, t.score])).toEqual([['a', 100], ['b', 24]]);
  });
  it('workload per assignee and aggregation across projects', async () => {
    const p1 = evaluateAll([mkItem({ status: 'DONE', assigneeId: 'u1' }), mkItem({ assigneeId: 'u2' })], START, TODAY);
    const p2 = evaluateAll([mkItem({ status: 'DONE', assigneeId: 'u1' }), mkItem({ assigneeId: 'u1', plannedDay: 1 })], START, TODAY);
    const agg = aggregate([{ projectId: 'p1', name: 'one', items: p1 }, { projectId: 'p2', name: 'two', items: p2 }]);
    expect(agg.projects[0].dashboard.physical).toBe(0.5);
    expect(agg.combined.total).toBe(4); expect(agg.combined.done).toBe(2);
    const u1 = agg.combined.workload.find((w) => w.assigneeId === 'u1')!;
    expect([u1.total, u1.done, u1.overdue]).toEqual([3, 2, 1]);
  });
  it('save as versioned firm template: planning data only, version bump, visibility', async () => {
    const d = taxDraft();
    let items = assign(d.items, {}, 'u1', ['u1']).items;
    items = items.map((i, n) => (n === 0 ? { ...i, status: 'DONE' as const, notes: 'secret', amountRial: 1 } : i));
    const t = templateFromChecklist(d.sections, items, { name: ' قالب من ', key: 'firm:a:mine', visibility: 'PRIVATE', existingVersions: [1, 2] });
    expect(t.set.version).toBe(3); expect(t.set.name).toBe('قالب من'); expect(t.itemCount).toBe(items.length);
    const flat = JSON.stringify(t.set);
    expect(flat).not.toContain('secret'); expect(flat).not.toContain('assigneeId');
    const sub = templateFromChecklist(d.sections, items, { name: 'x', key: 'k', visibility: 'FIRM', existingVersions: [], sectionIds: [d.sections[0].id] });
    expect(sub.set.modules.length).toBe(1); expect(sub.set.version).toBe(1);
    expect(() => templateFromChecklist(d.sections, items, { name: ' ', key: 'k', visibility: 'FIRM', existingVersions: [] })).toThrow();
    expect(() => templateFromChecklist(d.sections, items, { name: 'x', key: 'k', visibility: 'FIRM', existingVersions: [], itemIds: [] })).toThrow();
    expect(nextVersion([])).toBe(1);
    expect(templateVisibleTo({ tenantId: null, visibility: 'GLOBAL', ownerId: null }, { tenantId: 'A', userId: 'x' })).toBe(true);
    expect(templateVisibleTo({ tenantId: 'A', visibility: 'FIRM', ownerId: 'o' }, { tenantId: 'A', userId: 'x' })).toBe(true);
    expect(templateVisibleTo({ tenantId: 'A', visibility: 'PRIVATE', ownerId: 'o' }, { tenantId: 'A', userId: 'x' })).toBe(false);
    expect(templateVisibleTo({ tenantId: 'A', visibility: 'PRIVATE', ownerId: 'o' }, { tenantId: 'A', userId: 'o' })).toBe(true);
    expect(templateVisibleTo({ tenantId: 'A', visibility: 'FIRM', ownerId: 'o' }, { tenantId: 'B', userId: 'o' })).toBe(false);
  });
  it('Excel export: RTL, values only (no formulas), statuses computed, summary sheet', async () => {
    const d = taxDraft();
    let items = assign(d.items, {}, 'u1', ['u1']).items;
    items = publish(items).items;
    items = items.map((i, n) => (n === 0 ? { ...i, status: 'DONE' as const, progress: 100, plannedDay: 1, controlLevel: 2 } : n === 1 ? { ...i, plannedDay: 1 } : i));
    const ev = evaluateAll(items, START, TODAY);
    const buf = await buildChecklistWorkbook(
      { firm: 'موسسه نمونه', customer: 'شرکت الف', dossier: 'پرونده مالیاتی', project: 'پروژه مالیاتی ۱۴۰۳', year: 1403, startDate: START, team: 'تیم مالیاتی الف', today: TODAY, assignees: { u1: 'علی' } },
      d.sections, ev, dashboard(ev));
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('چک‌لیست')!;
    expect(ws.views[0].rightToLeft).toBe(true);
    expect(ws.rowCount).toBe(4 + items.length);
    expect(ws.getRow(4).getCell(4).value).toBe('شرح فعالیت');
    expect(ws.getRow(5).getCell(12).value).toBe('☑ انجام شد');
    expect(ws.getRow(6).getCell(12).value).toBe('⏰ عقب‌افتاده');
    expect(ws.getRow(5).getCell(7).value).toBe('علی');
    let formulas = 0; ws.eachRow((r) => r.eachCell((c) => { if (c.type === ExcelJS.ValueType.Formula) formulas++; }));
    expect(formulas).toBe(0);
    const sm = wb.getWorksheet('خلاصه')!;
    expect(sm.getRow(3).getCell(2).value).toBe(1); // done
  });
});

describe('role permissions', () => {
  const roles: Role[] = ['PLATFORM_ADMIN', 'FIRM_MANAGER', 'SUPERVISOR', 'STAFF', 'CLIENT'];
  const expectMatrix: Record<Role, string[]> = {
    PLATFORM_ADMIN: ['tenant.manage', 'user.manage'],
    FIRM_MANAGER: ['user.manage', 'team.manage', 'customer.read', 'customer.write', 'customer.note', 'dossier.write', 'project.read', 'project.write', 'template.read', 'template.save', 'template.manage', 'checklist.build', 'checklist.publish', 'checklist.export', 'item.execute', 'item.approve.supervisor', 'item.approve.manager', 'evidence.upload', 'dashboard.view', 'inbox.view', 'ticket.manage', 'notification.view', 'email.settings', 'finance.manage', 'fs.view', 'fs.upload', 'fs.remark', 'fs.manage', 'invoice.manage', 'report.project', 'meeting.write', 'time.log', 'time.manage', 'time.rates', 'sign.request', 'quality.declare', 'quality.manage'],
    SUPERVISOR: ['customer.read', 'customer.note', 'project.read', 'template.read', 'template.save', 'template.request', 'checklist.build', 'checklist.publish', 'checklist.export', 'item.execute', 'item.approve.supervisor', 'evidence.upload', 'dashboard.view', 'inbox.view', 'ticket.manage', 'notification.view', 'fs.view', 'fs.upload', 'fs.remark', 'fs.manage', 'report.project', 'meeting.write', 'time.log', 'time.manage', 'sign.request', 'quality.declare'],
    STAFF: ['project.read', 'item.execute', 'evidence.upload', 'inbox.view', 'notification.view', 'fs.view', 'fs.upload', 'fs.remark', 'time.log', 'quality.declare'],
    CLIENT: ['portal.use', 'notification.view'],
  };
  for (const r of roles) {
    it(`${r}: allowed exactly the expected actions`, async () => {
      for (const a of ACTIONS) expect(can(r, a), `${r} ${a}`).toBe(expectMatrix[r].includes(a));
    });
  }
  it('platform admin cannot touch firm data; staff cannot build, approve or see customers', async () => {
    for (const a of ['customer.read', 'project.read', 'checklist.build', 'item.execute', 'dashboard.view'] as const) expect(can('PLATFORM_ADMIN', a)).toBe(false);
    for (const a of ['checklist.build', 'item.approve.supervisor', 'customer.read', 'team.manage', 'dashboard.view'] as const) expect(can('STAFF', a)).toBe(false);
    expect(can('SUPERVISOR', 'item.approve.manager')).toBe(false);
    expect(can('SUPERVISOR', 'user.manage')).toBe(false);
  });
  const mem: Membership[] = [
    { teamId: 't1', userId: 'sup1', isSupervisor: true }, { teamId: 't1', userId: 'st1', isSupervisor: false },
    { teamId: 't2', userId: 'sup2', isSupervisor: true }, { teamId: 't1', userId: 'sup3', isSupervisor: false },
  ];
  it('team scoping: only the team supervisor builds/approves; others are limited', async () => {
    const p1 = { teamId: 't1' }, none = { teamId: null };
    expect(canBuildChecklist({ userId: 'sup1', role: 'SUPERVISOR' }, p1, mem)).toBe(true);
    expect(canBuildChecklist({ userId: 'sup2', role: 'SUPERVISOR' }, p1, mem)).toBe(false); // supervisor of another team
    expect(canBuildChecklist({ userId: 'sup3', role: 'SUPERVISOR' }, p1, mem)).toBe(false); // member but not supervisor
    expect(canBuildChecklist({ userId: 'st1', role: 'STAFF' }, p1, mem)).toBe(false);
    expect(canBuildChecklist({ userId: 'm', role: 'FIRM_MANAGER' }, p1, mem)).toBe(true);
    expect(canBuildChecklist({ userId: 'sup1', role: 'SUPERVISOR' }, none, mem)).toBe(false);
    expect(canViewProject({ userId: 'st1', role: 'STAFF' }, p1, mem)).toBe(true);
    expect(canViewProject({ userId: 'sup2', role: 'SUPERVISOR' }, p1, mem)).toBe(false);
    expect(canViewProject({ userId: 'p', role: 'PLATFORM_ADMIN' }, p1, mem)).toBe(false);
    expect(canApprove('SUPERVISOR', { userId: 'sup1', role: 'SUPERVISOR' }, p1, mem)).toBe(true);
    expect(canApprove('SUPERVISOR', { userId: 'sup2', role: 'SUPERVISOR' }, p1, mem)).toBe(false);
    expect(canApprove('MANAGER', { userId: 'sup1', role: 'SUPERVISOR' }, p1, mem)).toBe(false);
    expect(canApprove('MANAGER', { userId: 'm', role: 'FIRM_MANAGER' }, p1, mem)).toBe(true);
  });
});

describe('end-to-end flow in memory (the DB version runs on the owner machine)', () => {
  it('firm → customer → tax dossier → project 1403 → team → build from tax modules → assign → staff completes → supervisor & manager approve → dashboard', async () => {
    // CRM structure (plain objects stand in for rows)
    const firm = { id: 'firm-a' };
    const customer = { id: 'c1', tenantId: firm.id, name: 'شرکت نمونه' };
    const dossier = { id: 'd1', tenantId: firm.id, customerId: customer.id, type: 'TAX' as const };
    const team = { id: 't1', tenantId: firm.id, name: 'تیم مالیاتی الف' };
    const project = { id: 'p1', tenantId: firm.id, dossierId: dossier.id, year: 1403, startDate: START, teamId: team.id };
    const members: Membership[] = [{ teamId: team.id, userId: SUP.userId, isSupervisor: true }, { teamId: team.id, userId: STAFF.userId, isSupervisor: false }];
    expect(canBuildChecklist(SUP, project, members)).toBe(true);

    // supervisor builds from the suggested set
    expect(suggestSetKey(dossier.type)).toBe('TAX_AUDIT');
    const draft = buildSnapshot(tplSets, [{ setKey: 'TAX_AUDIT', moduleCode: 'TAX-002' }], mk);
    let items: EItem[] = draft.items.map((i) => ({ ...i, plannedDay: 10 }));
    items = updateItem(items, items[0].id, { controlLevel: 3 });
    items = updateItem(items, items[1].id, { controlLevel: 2 });
    items = assign(items, {}, STAFF.userId, [SUP.userId, STAFF.userId]).items;
    expect(inboxFor(items, STAFF.userId).length).toBe(0); // still drafts
    items = publish(items).items;
    const total = items.length;
    expect(inboxFor(items, STAFF.userId).length).toBe(total);

    // staff completes the first three items (docs complete), the rest stay open
    const doneIds = items.slice(0, 3).map((i) => i.id);
    items = items.map((i) => (doneIds.includes(i.id) ? applyExecutionUpdate(i, { status: 'DONE', docs: 'COMPLETE' }, STAFF, '1403/02/12') : i));
    let ev = evaluateAll(items, project.startDate, '1403/02/12');
    let d = dashboard(ev);
    expect(d.done).toBe(3); expect(d.total).toBe(total);
    expect(d.physical).toBeCloseTo(3 / total, 10);
    expect(d.waitingSupervisor).toBe(2); // item 0 (level 3) and item 1 (level 2); item 2 has level... see below
    expect(d.approvedProgress).toBeLessThan(d.physical);

    // supervisor approves level ≥ 2 items, manager signs level 3
    items = items.map((i) => (doneIds.includes(i.id) && i.controlLevel >= 2 ? approve(i, 'SUPERVISOR', SUP) : i));
    items = items.map((i) => (doneIds.includes(i.id) && i.controlLevel >= 3 ? approve(i, 'MANAGER', MGR) : i));
    ev = evaluateAll(items, project.startDate, '1403/02/12');
    d = dashboard(ev);
    expect(d.waitingSupervisor).toBe(0); expect(d.waitingManager).toBe(0);
    expect(d.approvedProgress).toBeCloseTo(3 / total, 10);
    expect(d.physical).toBeCloseTo(3 / total, 10);

    // after the planned day passes the open items become overdue; done ones never do
    // planned day 10 = 1403/02/10 < 1403/02/12 → every OPEN item is overdue; the 3 done items are not
    ev = evaluateAll(items, project.startDate, '1403/02/12');
    expect(dashboard(ev).overdue).toBe(total - 3);
    expect(ev.filter((i) => doneIds.includes(i.id)).every((i) => i.finalStatus === 'DONE')).toBe(true);
    // and on the planned day itself nothing is overdue yet
    expect(dashboard(evaluateAll(items, project.startDate, '1403/02/10')).overdue).toBe(0);
  });
});

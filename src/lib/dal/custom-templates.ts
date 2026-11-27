import { and, eq, inArray } from 'drizzle-orm';
import { schema } from '@/db';
import { randomUUID } from 'node:crypto';
import { storeFile } from '../files';
import { notify, queueFlush } from './notifications';
import type { Attachment } from '../engine/types';
import { type Ctx, invalid, need, notFound, one, str, tenantOf } from './core';

/**
 * Firm-written checklists («چک‌لیست اختصاصی»). They are ordinary rows of template_sets/modules/items owned by the firm
 * (so the checklist builder, snapshots and exports work unchanged), flagged by params.custom = true:
 *   params.category / params.instructions  → checklist category and general instruction
 *   module.procedure                       → section instruction;  module.sources → section attachments (JSON)
 *   item.extra._ins / _att / _wp           → item instruction, item attachments, input columns
 * Only the firm manager writes them (template.manage); supervisors send a request (requestCustomChecklist).
 */
const { templateSets, templateModules, templateItems } = schema;
const parse = <T,>(s: string | null, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };

export interface ColDef { k: string; l: string; o?: string[] }
const MAX_ATT = 10;

async function ownSet(ctx: Ctx, setId: string) {
  need(ctx, 'template.manage');
  const t = tenantOf(ctx);
  const set = one(await ctx.db.select().from(templateSets).where(and(eq(templateSets.id, setId), eq(templateSets.tenantId, t))), 'چک‌لیست پیدا نشد');
  const params = parse<Record<string, unknown>>(set.paramsJson, {});
  if (params.custom !== true) throw invalid('فقط چک‌لیست‌های اختصاصی موسسه قابل ویرایش‌اند');
  return { set, params, t };
}
async function ownModule(ctx: Ctx, moduleId: string) {
  need(ctx, 'template.manage');
  const mod = one(await ctx.db.select().from(templateModules).where(eq(templateModules.id, moduleId)), 'بخش پیدا نشد');
  return { mod, ...(await ownSet(ctx, mod.setId)) };
}
async function ownItem(ctx: Ctx, itemId: string) {
  need(ctx, 'template.manage');
  const item = one(await ctx.db.select().from(templateItems).where(eq(templateItems.id, itemId)), 'آیتم پیدا نشد');
  return { item, ...(await ownModule(ctx, item.moduleId)) };
}

/** «برچسب» or «برچسب | گزینه۱، گزینه۲» per line → column definitions; keys of unchanged labels are kept stable. */
export function parseColumns(text: string, previous: ColDef[] = []): ColDef[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 12) throw invalid('حداکثر ۱۲ ستون ورودی برای هر آیتم مجاز است');
  const used = new Set<string>(); const out: ColDef[] = [];
  const byLabel = new Map(previous.map((c) => [c.l, c.k]));
  let n = 0;
  for (const line of lines) {
    const [label, opts] = line.split('|').map((x) => x.trim());
    if (!label) continue;
    if (label.length > 80) throw invalid('برچسب ستون بیش از حد طولانی است');
    let k = byLabel.get(label);
    if (!k || used.has(k)) { do { n++; k = `c${n}`; } while (used.has(k) || previous.some((p) => p.k === k && p.l !== label)); }
    used.add(k);
    const o = opts ? opts.split(/[,،]/).map((x) => x.trim()).filter(Boolean) : [];
    out.push(o.length ? { k, l: label, o } : { k, l: label });
  }
  return out;
}
export const columnsText = (cols: ColDef[]) => cols.map((c) => (c.o?.length ? `${c.l} | ${c.o.join('، ')}` : c.l)).join('\n');

// ---------- checklists ----------
export async function listCategories(ctx: Ctx): Promise<string[]> {
  need(ctx, 'template.read');
  const t = tenantOf(ctx);
  const set = new Set<string>();
  for (const r of (await ctx.db.select().from(templateSets).where(eq(templateSets.tenantId, t)))) {
    const p = parse<Record<string, unknown>>(r.paramsJson, {});
    if (p.custom === true && typeof p.category === 'string' && p.category) set.add(p.category);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'fa'));
}

export async function createCustomSet(ctx: Ctx, input: { name: string; category?: string | null; instructions?: string | null }) {
  need(ctx, 'template.manage');
  const t = tenantOf(ctx);
  const name = str(input.name, 'نام چک‌لیست', 200)!;
  const category = str(input.category, 'دسته‌بندی', 80, false) ?? 'بدون دسته';
  const instructions = str(input.instructions, 'دستورالعمل', 5000, false);
  const dup = await ctx.db.select({ id: templateSets.id, n: templateSets.name }).from(templateSets).where(eq(templateSets.tenantId, t));
  if (dup.some((d) => d.n === name)) throw invalid('چک‌لیستی با این نام در موسسه وجود دارد');
  const set = (await ctx.db.insert(templateSets).output().values({
      tenantId: t, key: `custom:${randomUUID()}`, name, suggestedFor: null, version: 1, visibility: 'FIRM', ownerId: ctx.userId,
      paramsJson: JSON.stringify({ custom: true, category, instructions: instructions ?? '' }), sourceFile: null,
    }))[0];
  return { setId: set.id };
}

export async function updateCustomSet(ctx: Ctx, setId: string, input: { name: string; category?: string | null; instructions?: string | null }) {
  const { set, params, t } = await ownSet(ctx, setId);
  const name = str(input.name, 'نام چک‌لیست', 200)!;
  const category = str(input.category, 'دسته‌بندی', 80, false) ?? 'بدون دسته';
  const instructions = str(input.instructions, 'دستورالعمل', 5000, false);
  const dup = await ctx.db.select({ id: templateSets.id, n: templateSets.name }).from(templateSets).where(eq(templateSets.tenantId, t));
  if (dup.some((d) => d.n === name && d.id !== set.id)) throw invalid('چک‌لیستی با این نام در موسسه وجود دارد');
  await ctx.db.update(templateSets).set({ name, paramsJson: JSON.stringify({ ...params, category, instructions: instructions ?? '' }) }).where(eq(templateSets.id, set.id));
}

/** Existing project checklists are snapshots and stay as they are. */
export async function deleteCustomSet(ctx: Ctx, setId: string) {
  const { set } = await ownSet(ctx, setId);
  await ctx.db.delete(templateSets).where(eq(templateSets.id, set.id));
}

// ---------- sections ----------
export async function addCustomModule(ctx: Ctx, setId: string, input: { title: string; instructions?: string | null }) {
  const { set, t } = await ownSet(ctx, setId);
  const title = str(input.title, 'عنوان بخش', 200)!;
  const instructions = str(input.instructions, 'دستورالعمل بخش', 5000, false);
  const mods = await ctx.db.select().from(templateModules).where(eq(templateModules.setId, set.id));
  const nums = mods.map((m) => Number(/^S(\d+)$/.exec(m.code)?.[1] ?? 0));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  const mod = (await ctx.db.insert(templateModules).output().values({
      tenantId: t, setId: set.id, code: `S${String(next).padStart(2, '0')}`, title, procedure: instructions, sources: '[]',
      sortOrder: mods.length ? Math.max(...mods.map((m) => m.sortOrder)) + 1 : 0,
    }))[0];
  return { moduleId: mod.id };
}

export async function updateCustomModule(ctx: Ctx, moduleId: string, input: { title: string; instructions?: string | null }) {
  const { mod } = await ownModule(ctx, moduleId);
  await ctx.db.update(templateModules).set({ title: str(input.title, 'عنوان بخش', 200)!, procedure: str(input.instructions, 'دستورالعمل بخش', 5000, false) }).where(eq(templateModules.id, mod.id));
}

export async function deleteCustomModule(ctx: Ctx, moduleId: string) {
  const { mod } = await ownModule(ctx, moduleId);
  await ctx.db.delete(templateModules).where(eq(templateModules.id, mod.id));
}

// ---------- items ----------
export interface CustomItemInput {
  title: string; subtitle?: string | null; instruction?: string | null; role?: string | null; priority?: string | null;
  legalRef?: string | null; columns?: string | null;
}
export async function getCustomItem(ctx: Ctx, itemId: string) {
  const { item } = await ownItem(ctx, itemId);
  const extra = parse<Record<string, string | number>>(item.extraJson, {});
  return { ...item, instruction: String(extra._ins ?? ''), columns: parse<ColDef[]>(String(extra._wp ?? '[]'), []), attachments: parse<Attachment[]>(String(extra._att ?? '[]'), []) };
}

export async function addCustomItem(ctx: Ctx, moduleId: string, input: CustomItemInput) {
  const { mod, t } = await ownModule(ctx, moduleId);
  const title = str(input.title, 'عنوان آیتم', 500)!;
  const extra: Record<string, string | number> = {};
  const ins = str(input.instruction, 'دستورالعمل', 5000, false); if (ins) extra._ins = ins;
  const cols = parseColumns(input.columns ?? ''); if (cols.length) extra._wp = JSON.stringify(cols);
  const existing = await ctx.db.select({ so: templateItems.sortOrder, code: templateItems.code }).from(templateItems).where(eq(templateItems.moduleId, mod.id));
  const n = existing.length ? Math.max(...existing.map((e) => e.so)) + 1 : 0;
  const row = (await ctx.db.insert(templateItems).output().values({
      tenantId: t, moduleId: mod.id, sectionTitle: null, sectionKind: 'question', kind: 'row', code: `${mod.code}-${String(n + 1).padStart(2, '0')}`, title,
      subtitle: str(input.subtitle, 'توضیح', 2000, false), role: str(input.role, 'نقش', 80, false), priority: str(input.priority, 'اولویت', 40, false),
      legalRef: str(input.legalRef, 'مرجع', 500, false), controlLevel: 1, extraJson: JSON.stringify(extra), sortOrder: n,
    }))[0];
  return { itemId: row.id };
}

export async function updateCustomItem(ctx: Ctx, itemId: string, input: CustomItemInput) {
  const { item } = await ownItem(ctx, itemId);
  const extra = parse<Record<string, string | number>>(item.extraJson, {});
  const ins = str(input.instruction, 'دستورالعمل', 5000, false);
  if (ins) extra._ins = ins; else delete extra._ins;
  const cols = parseColumns(input.columns ?? '', parse<ColDef[]>(String(extra._wp ?? '[]'), []));
  if (cols.length) extra._wp = JSON.stringify(cols); else delete extra._wp;
  await ctx.db.update(templateItems).set({
        title: str(input.title, 'عنوان آیتم', 500)!, subtitle: str(input.subtitle, 'توضیح', 2000, false), role: str(input.role, 'نقش', 80, false),
        priority: str(input.priority, 'اولویت', 40, false), legalRef: str(input.legalRef, 'مرجع', 500, false), extraJson: JSON.stringify(extra),
      }).where(eq(templateItems.id, item.id));
}

export async function deleteCustomItem(ctx: Ctx, itemId: string) {
  const { item } = await ownItem(ctx, itemId);
  await ctx.db.delete(templateItems).where(eq(templateItems.id, item.id));
}

// ---------- attachments (stored under data/uploads/<tenant>/guides/) ----------
export async function addGuideFile(ctx: Ctx, target: { kind: 'item' | 'module'; id: string }, file: { name: string; bytes: Buffer }) {
  if (target.kind === 'item') {
    const { item, t } = await ownItem(ctx, target.id);
    const extra = parse<Record<string, string | number>>(item.extraJson, {});
    const list = parse<Attachment[]>(String(extra._att ?? '[]'), []);
    if (list.length >= MAX_ATT) throw invalid(`حداکثر ${MAX_ATT} پیوست برای هر آیتم مجاز است`);
    const f = storeFile(t, 'guides', file.name, file.bytes);
    extra._att = JSON.stringify([...list, { f: f.storedName, n: f.originalName }]);
    await ctx.db.update(templateItems).set({ extraJson: JSON.stringify(extra) }).where(eq(templateItems.id, item.id));
  } else {
    const { mod, t } = await ownModule(ctx, target.id);
    const list = parse<Attachment[]>(mod.sources, []);
    if (list.length >= MAX_ATT) throw invalid(`حداکثر ${MAX_ATT} پیوست برای هر بخش مجاز است`);
    const f = storeFile(t, 'guides', file.name, file.bytes);
    await ctx.db.update(templateModules).set({ sources: JSON.stringify([...list, { f: f.storedName, n: f.originalName }]) }).where(eq(templateModules.id, mod.id));
  }
}

export async function removeGuideFile(ctx: Ctx, target: { kind: 'item' | 'module'; id: string }, stored: string) {
  if (target.kind === 'item') {
    const { item } = await ownItem(ctx, target.id);
    const extra = parse<Record<string, string | number>>(item.extraJson, {});
    const list = parse<Attachment[]>(String(extra._att ?? '[]'), []).filter((a) => a.f !== stored);
    if (list.length) extra._att = JSON.stringify(list); else delete extra._att;
    await ctx.db.update(templateItems).set({ extraJson: JSON.stringify(extra) }).where(eq(templateItems.id, item.id));
  } else {
    const { mod } = await ownModule(ctx, target.id);
    await ctx.db.update(templateModules).set({ sources: JSON.stringify(parse<Attachment[]>(mod.sources, []).filter((a) => a.f !== stored)) }).where(eq(templateModules.id, mod.id));
  }
}

// ---------- supervisor request ----------
/** A supervisor asks the firm manager(s) for a new/changed custom checklist: in-app notification (+ e-mail when the firm has mail set up). */
export async function requestCustomChecklist(ctx: Ctx, input: { title: string; note?: string | null }) {
  need(ctx, 'template.request');
  const t = tenantOf(ctx);
  const title = str(input.title, 'عنوان درخواست', 200)!;
  const note = str(input.note, 'توضیح', 3000, false);
  const mgrs = (await ctx.db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.tenantId, t), eq(schema.users.role, 'FIRM_MANAGER'), eq(schema.users.active, true)))).map((m) => m.id);
  if (!mgrs.length) throw notFound('مدیر فعالی برای دریافت درخواست وجود ندارد');
  const me = (await ctx.db.select({ n: schema.users.fullName }).from(schema.users).where(eq(schema.users.id, ctx.userId)))[0];
  await notify(ctx.db, t, mgrs, { kind: 'TEMPLATE_REQUEST', subject: `درخواست چک‌لیست اختصاصی: ${title}`, body: `${me?.n ?? 'سرپرست'}: ${title}${note ? `\n${note}` : ''}`, link: '/templates/custom' }, true);
  await queueFlush(ctx.db, t);
  return { sent: mgrs.length };
}

/** Which guide files are referenced by a set (used to clean disk files if ever needed / for tests). */
export async function guideFilesOf(ctx: Ctx, setId: string): Promise<string[]> {
  const { set } = await ownSet(ctx, setId);
  const mods = await ctx.db.select().from(templateModules).where(eq(templateModules.setId, set.id));
  const out = mods.flatMap((m) => parse<Attachment[]>(m.sources, []).map((a) => a.f));
  if (mods.length) for (const i of (await ctx.db.select().from(templateItems).where(inArray(templateItems.moduleId, mods.map((m) => m.id))))) out.push(...parse<Attachment[]>(String(parse<Record<string, string>>(i.extraJson, {})._att ?? '[]'), []).map((a) => a.f));
  return out;
}

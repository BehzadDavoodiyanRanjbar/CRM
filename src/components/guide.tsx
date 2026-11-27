import type { Attachment } from '@/lib/engine/types';

export const parseAtt = (v: unknown): Attachment[] => { try { const a = JSON.parse(String(v ?? '[]')); return Array.isArray(a) ? a.filter((x) => x && typeof x.f === 'string') : []; } catch { return []; } };

export function AttachLinks({ list }: { list: Attachment[] }) {
  if (!list.length) return null;
  return <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">{list.map((a) => <li key={a.f}>📎 <a className="text-brand hover:underline" href={`/api/guides/${a.f}?n=${encodeURIComponent(a.n)}`}>{a.n}</a></li>)}</ul>;
}

/** Firm-written guidance for employees (checklist → section → item), shown on the item page. */
export function GuideBox({ extra }: { extra: Record<string, string | number> }) {
  const parts = [
    { t: 'دستورالعمل کلی چک‌لیست', v: extra._cins, a: [] as Attachment[] },
    { t: 'دستورالعمل این بخش', v: extra._sins, a: parseAtt(extra._satt) },
    { t: 'دستورالعمل این آیتم', v: extra._ins, a: parseAtt(extra._att) },
  ].filter((p) => (p.v && String(p.v).trim()) || p.a.length);
  if (!parts.length) return null;
  return <div className="card mb-6 border-sky-300 bg-sky-50 space-y-3"><h2 className="font-semibold text-sky-900">دستورالعمل برای انجام این آیتم</h2>
    {parts.map((p) => <div key={p.t}><div className="text-xs font-semibold text-sky-800">{p.t}</div>{p.v ? <p className="text-sm whitespace-pre-line">{String(p.v)}</p> : null}<AttachLinks list={p.a} /></div>)}</div>;
}

/** Upload / remove form for guide files (manager editor pages). */
export function AttachEditor({ list, kind, id, back, add, remove }: { list: Attachment[]; kind: 'item' | 'module'; id: string; back: string; add: (fd: FormData) => Promise<void>; remove: (fd: FormData) => Promise<void> }) {
  return <div className="space-y-2"><div className="text-sm font-semibold">پیوست‌ها (PDF، Word، تصویر و…؛ تا ۱۰ مگابایت)</div>
    {list.length === 0 && <div className="text-xs text-slate-500">پیوستی ندارد.</div>}
    {list.map((a) => <form key={a.f} action={remove} className="flex items-center gap-3 text-sm"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="file" value={a.f} /><a className="text-brand hover:underline" href={`/api/guides/${a.f}?n=${encodeURIComponent(a.n)}`}>📎 {a.n}</a><button className="btn-danger">حذف</button></form>)}
    <form action={add} className="flex flex-wrap items-center gap-2"><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /><input type="file" name="file" required className="text-sm" /><button className="btn-ghost">افزودن پیوست</button></form></div>;
}

'use client';
import { useEffect, useState } from 'react';

const faDigits = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** «انتخاب همه / لغو انتخاب» for the module checkboxes of one template set (the boxes carry data-set={setId}). */
export function SelectAllModules({ setId }: { setId: string }) {
  const [count, setCount] = useState(0);
  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][data-set="${setId}"]`));
  const refresh = () => setCount(boxes().filter((b) => b.checked).length);
  useEffect(() => {
    refresh();
    const on = (e: Event) => { if ((e.target as HTMLElement | null)?.getAttribute?.('data-set') === setId) refresh(); };
    document.addEventListener('change', on);
    return () => document.removeEventListener('change', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setId]);
  const setAll = (v: boolean) => { boxes().forEach((b) => { b.checked = v; }); refresh(); };
  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      <button type="button" className="btn-ghost" onClick={() => setAll(true)}>انتخاب همه ماژول‌ها</button>
      <button type="button" className="btn-ghost" onClick={() => setAll(false)}>لغو انتخاب</button>
      <span className="text-xs text-slate-600">{faDigits(count)} ماژول انتخاب شده</span>
    </div>
  );
}

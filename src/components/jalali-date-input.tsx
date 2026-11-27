'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { dayNumberToJalali, formatJalali, jalaliMonthLength, jalaliToDayNumber, jalaliWeekday, parseJalali, todayJalali } from '@/lib/jalali';
import { toFaDigits } from '@/lib/text';

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const WEEK = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const fa = (n: number | string) => toFaDigits(String(n));

interface Props { name?: string; id?: string; defaultValue?: string | null; value?: string; onChange?: (v: string) => void; placeholder?: string; required?: boolean; disabled?: boolean; className?: string; style?: React.CSSProperties; dir?: 'ltr' | 'rtl'; autoFocus?: boolean }

/** ورودی تاریخ شمسی با تقویم جلالی کنار آن. مقدار همیشه به‌صورت متن «۱۴۰۵/۰۸/۱۶» در فرم می‌رود (name)، پس با Server Actionها بدون تغییر کار می‌کند. */
export function JalaliDateInput({ name, id, defaultValue, value, onChange, placeholder = '1405/01/01', required, disabled, className = 'inp', style, dir = 'ltr', autoFocus }: Props) {
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue ?? '');
  const text = controlled ? value : inner;
  const set = (v: string) => { if (!controlled) setInner(v); onChange?.(v); };
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null); const pop = useRef<HTMLDivElement>(null);
  const sel = parseJalali(text);
  const today = parseJalali(todayJalali())!;
  const [view, setView] = useState<{ y: number; m: number }>({ y: (sel ?? today).y, m: (sel ?? today).m });
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect(); const w = 272, h = 330;
    const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    const top = r.bottom + h + 8 > window.innerHeight && r.top > h + 8 ? r.top - h - 4 : r.bottom + 4;
    setPos({ top, left });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!wrap.current?.contains(t) && !pop.current?.contains(t)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key); window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);

  const toggle = () => { if (disabled) return; const s = parseJalali(text) ?? today; setView({ y: s.y, m: s.m }); setOpen((o) => !o); };
  const shift = (dm: number) => setView((v) => { const t = v.y * 12 + (v.m - 1) + dm; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; });
  const pick = (d: number) => { set(formatJalali({ y: view.y, m: view.m, d })); setOpen(false); };
  const len = jalaliMonthLength(view.y, view.m); const lead = jalaliWeekday({ y: view.y, m: view.m, d: 1 });
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  void dayNumberToJalali; void jalaliToDayNumber;
  const isSel = (d: number) => !!sel && sel.y === view.y && sel.m === view.m && sel.d === d;
  const isToday = (d: number) => today.y === view.y && today.m === view.m && today.d === d;

  return (
    <div ref={wrap} className="jd" style={style}>
      <input id={id} name={name} value={text} onChange={(e) => set(e.target.value)} className={className} dir={dir} placeholder={placeholder} required={required} disabled={disabled} autoComplete="off" autoFocus={autoFocus} inputMode="numeric" />
      <button type="button" className="jd-btn" onClick={toggle} disabled={disabled} aria-label="باز کردن تقویم" title="تقویم شمسی">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3" /><path d="M3 9.5h18M8 3v3M16 3v3" /></svg>
      </button>
      {open && pos && createPortal(
        <div ref={pop} className="jd-pop" dir="rtl" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label="تقویم شمسی">
          <div className="jd-head"><button type="button" onClick={() => shift(-12)} aria-label="سال قبل">«</button><button type="button" onClick={() => shift(-1)} aria-label="ماه قبل">‹</button>
            <b>{MONTHS[view.m - 1]} {fa(view.y)}</b>
            <button type="button" onClick={() => shift(1)} aria-label="ماه بعد">›</button><button type="button" onClick={() => shift(12)} aria-label="سال بعد">»</button></div>
          <div className="jd-grid jd-week">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="jd-grid">{cells.map((d, i) => d === null ? <span key={i} /> : <button type="button" key={i} className={`${isSel(d) ? 'sel' : ''} ${isToday(d) ? 'today' : ''} ${(lead + d - 1) % 7 === 6 ? 'fri' : ''}`} onClick={() => pick(d)}>{fa(d)}</button>)}</div>
          <div className="jd-foot"><button type="button" onClick={() => { set(formatJalali(today)); setOpen(false); }}>امروز</button><button type="button" onClick={() => { set(''); setOpen(false); }}>پاک کردن</button></div>
        </div>, document.body)}
    </div>);
}

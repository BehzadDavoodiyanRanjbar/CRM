'use client';
import { useState } from 'react';
import { Button, Checkbox, Input, Radio, Space } from 'antd';
import { JalaliDateInput } from '@/components/jalali-date-input';
import { isoToJalali, jalaliToIso } from '@/lib/jalali';
import type { FilterOption, FilterType } from './types';

/** محتوای منوی فیلتر هر ستون؛ مقدار به‌صورت رشته‌ی آدرس‌پذیر برمی‌گردد (text | از~تا | a|b). */
export function DataTableFilter({ type, options = [], value, onApply, onClear }: { type: FilterType; options?: FilterOption[]; value: string; onApply: (v: string) => void; onClear: () => void }) {
  const [v, setV] = useState(value);
  const [lo, hi] = value.split('~');
  // تاریخ‌ها در آدرس به‌صورت میلادی (ISO) می‌مانند ولی به کاربر شمسی نشان داده می‌شوند
  const conv = (x: string | undefined) => (type === 'date' ? isoToJalali(x ?? '') || (x ?? '') : x ?? '');
  const [range, setRange] = useState<[string, string]>([conv(lo), conv(hi)]);
  const body = (() => {
    if (type === 'number' || type === 'date') {
      if (type === 'date') return (<Space direction="vertical" size={6} style={{ width: 230 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 24 }}>از</span><JalaliDateInput value={range[0]} onChange={(x) => setRange([x, range[1]])} style={{ flex: 1 }} /></div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 24 }}>تا</span><JalaliDateInput value={range[1]} onChange={(x) => setRange([range[0], x])} style={{ flex: 1 }} /></div>
      </Space>);
      const t = 'number';
      return (<Space direction="vertical" size={6}>
        <Input type={t} dir="ltr" addonBefore="از" value={range[0]} onChange={(e) => setRange([e.target.value, range[1]])} />
        <Input type={t} dir="ltr" addonBefore="تا" value={range[1]} onChange={(e) => setRange([range[0], e.target.value])} />
      </Space>);
    }
    if (type === 'select') return (<Radio.Group value={v} onChange={(e) => setV(e.target.value)}><Space direction="vertical">{options.map((o) => <Radio key={o.value} value={o.value}>{o.label}</Radio>)}</Space></Radio.Group>);
    if (type === 'multiselect') return (<Checkbox.Group value={v ? v.split('|') : []} onChange={(a) => setV((a as string[]).join('|'))}><Space direction="vertical">{options.map((o) => <Checkbox key={o.value} value={o.value}>{o.label}</Checkbox>)}</Space></Checkbox.Group>);
    return <Input autoFocus allowClear value={v} onChange={(e) => setV(e.target.value)} onPressEnter={() => onApply(v)} placeholder="جستجو در این ستون" />;
  })();
  const out = (x: string) => (type === 'date' ? jalaliToIso(x) : x);
  const val = type === 'number' || type === 'date' ? (out(range[0]) || out(range[1]) ? `${out(range[0])}~${out(range[1])}` : '') : v;
  return (
    <div style={{ padding: 12, minWidth: 220 }}>
      {body}
      <Space style={{ marginTop: 12, width: '100%', justifyContent: 'space-between' }}>
        <Button size="small" type="primary" onClick={() => onApply(val)}>اعمال</Button>
        <Button size="small" onClick={() => { setV(''); setRange(['', '']); onClear(); }}>پاک‌کردن</Button>
      </Space>
    </div>
  );
}

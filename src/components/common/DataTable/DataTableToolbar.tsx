'use client';
import { Button, Checkbox, Dropdown, Input, Space, Tag } from 'antd';
import { ClearOutlined, ColumnHeightOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { Table } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { useDebouncedCommit } from './hooks/useDataTable';

export function DataTableToolbar<T>({ table, search, onSearch, filterTags, onClearFilter, onResetAll, loading, onReload, extra, selectedCount, bulk }: {
  table: Table<T>; search?: { placeholder: string }; onSearch: (v: string) => void; globalValue: string;
  filterTags: Array<{ id: string; title: string; text: string }>; onClearFilter: (id: string) => void; onResetAll: () => void;
  loading: boolean; onReload: () => void; extra?: ReactNode; selectedCount: number; bulk?: ReactNode;
}) {
  const [text, setText] = useDebouncedCommit(table.getState().globalFilter ?? '', onSearch);
  const cols = table.getAllLeafColumns();
  return (
    <div style={{ marginBottom: 12 }}>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
        <Space wrap>
          {search && <Input allowClear prefix={<SearchOutlined />} value={text} onChange={(e) => setText(e.target.value)} placeholder={search.placeholder} style={{ width: 320, maxWidth: '100%' }} aria-label="جستجوی کلی" />}
          {extra}
        </Space>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={onReload} loading={loading} aria-label="بارگذاری دوباره" />
          <Dropdown trigger={['click']} popupRender={() => (
            <div style={{ background: '#fff', padding: 8, borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,.15)', display: 'grid', gap: 4 }}>
              {cols.map((c) => <Checkbox key={c.id} checked={c.getIsVisible()} onChange={c.getToggleVisibilityHandler()}>{c.columnDef.meta?.title ?? c.id}</Checkbox>)}
            </div>)}>
            <Button icon={<ColumnHeightOutlined />}>ستون‌ها</Button>
          </Dropdown>
        </Space>
      </Space>
      {(filterTags.length > 0) && (
        <Space wrap style={{ marginTop: 8 }}>
          {filterTags.map((t) => <Tag key={t.id} closable onClose={(e) => { e.preventDefault(); onClearFilter(t.id); }}>{t.title}: {t.text}</Tag>)}
          <Button size="small" type="link" icon={<ClearOutlined />} onClick={onResetAll}>پاک‌کردن همه‌ی فیلترها</Button>
        </Space>
      )}
      {selectedCount > 0 && bulk && <div style={{ marginTop: 8, padding: '8px 12px', background: '#eff6ff', borderRadius: 8 }}><Space wrap><b>{selectedCount.toLocaleString('fa')} ردیف انتخاب شده</b>{bulk}</Space></div>}
    </div>
  );
}

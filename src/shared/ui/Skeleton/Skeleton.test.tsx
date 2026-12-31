import { render, screen } from '@testing-library/react';
import { TableSkeleton } from './Skeleton';

const rowsOf = () => Array.from(screen.getByRole('status').children).slice(1); // 첫째는 '불러오는 중이에요.'
const cellsOf = (row: Element | undefined) => Array.from(row?.children ?? []);

describe('TableSkeleton', () => {
  it('머리글 한 줄과 rows만큼의 줄, 줄마다 cols칸', () => {
    render(<TableSkeleton rows={3} cols={4} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveClass('tHead');
    rows.forEach((r) => expect(cellsOf(r)).toHaveLength(4));
  });

  it('card는 칸 차례대로 카드의 칸 높이를 고르고, 적지 않은 칸은 글자 한 줄', () => {
    render(<TableSkeleton rows={1} cols={4} card={['photo', 'text', 'badge']} />);
    expect(cellsOf(rowsOf()[1]).map((c) => c.className)).toEqual(['tCell photo', 'tCell text', 'tCell badge', 'tCell text']);
  });

  it('folded는 뒤에서부터 그만큼만 한 줄로 접는다', () => {
    render(<TableSkeleton rows={4} folded={3} />);
    expect(rowsOf().map((r) => r.classList.contains('folded'))).toEqual([false, false, true, true, true]);
  });

  // jsdom은 미디어 조건을 계산하지 않아 파일을 직접 읽는다(DataTable.test와 같은 방식). 여백이 다르면 줄 수만큼 어긋난다
  it('767 이하 카드의 안쪽 여백과 칸 나눔이 DataTable과 같다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const card = (file: string) => {
      const css = readFileSync(`src/shared/ui/${file}`, 'utf8');
      return css.slice(css.indexOf('@media (max-width: 767px)'));
    };
    const value = (css: string, selector: string, prop: string) =>
      new RegExp(`\\n  ${selector.replace(/[.()[\]]/g, '\\$&')}\\s*\\{[^}]*?\\b${prop}:\\s*([^;]+);`).exec(css)?.[1];
    const table = card('DataTable/DataTable.module.css');
    const skeleton = card('Skeleton/Skeleton.module.css');
    expect(value(skeleton, '.tRow', 'padding')).toBe('12px 14px');
    expect(value(table, '.table tr', 'padding')).toBe('12px 14px');
    expect(value(skeleton, '.tCell', 'padding')).toBe(value(table, '.table td', 'padding'));
    expect(value(skeleton, '.tCell:first-child', 'padding-bottom')).toBe(value(table, '.table td:first-child', 'padding-bottom'));
    expect(value(skeleton, '.tCell', 'grid-template-columns')).toBe(value(table, '.table td[data-label]:not(:first-child)', 'grid-template-columns'));
  });
});

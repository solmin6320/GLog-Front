import { render, screen } from '@testing-library/react';
import { DataTable, type Column } from './DataTable';

type Row = { id: string; name: string };
const columns: Column<Row>[] = [
  { key: 'name', header: '이름', render: (r) => r.name },
  { key: 'n', header: '수', render: () => '1', align: 'right' },
];

describe('DataTable 숫자 칸', () => {
  it('num인 칸에만 숫자 폭을 맞춘다 — 이름 칸과 머리글은 그대로', () => {
    const cols: Column<Row>[] = [columns[0]!, { ...columns[1]!, num: true }];
    render(<DataTable columns={cols} rows={[{ id: '1', name: '정글111' }]} rowKey={(r) => r.id} />);
    expect(screen.getByRole('cell', { name: '정글111' })).not.toHaveClass('num');
    expect(screen.getByRole('cell', { name: '1' })).toHaveClass('num', 'r');
    expect(screen.getByRole('columnheader', { name: '수' })).not.toHaveClass('num');
  });
});

describe('DataTable 빈 줄', () => {
  it('행이 없으면 모든 열을 덮는 빈 줄 하나를 그린다', () => {
    render(<DataTable columns={columns} rows={[]} rowKey={(r) => r.id} empty="아직 만든 팀이 없어요." />);
    const cell = screen.getByText('아직 만든 팀이 없어요.');
    expect(cell.tagName).toBe('TD');
    expect(cell).toHaveClass('empty');
    expect(cell).toHaveAttribute('colspan', '2');
    expect(cell).not.toHaveAttribute('data-label');
  });

  // jsdom은 미디어 조건과 구체성을 계산하지 않고 vitest는 CSS 모듈을 처리하지 않아 파일을 직접 읽는다(Drawer.test와 같은 방식).
  // 767 이하 빈 줄은 첫 칸이라 `.table td`(왼쪽) · `.table td:first-child`(600)에 덮였다 — 같은 구체성으로 뒤에 둔다.
  it('767 이하에서도 가운데 · 보통 굵기 (768 이상과 같은 모양)', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    const css = readFileSync('src/shared/ui/DataTable/DataTable.module.css', 'utf8'); // 저장소 뿌리 기준
    const media = css.slice(css.indexOf('@media (max-width: 767px)'));
    const rule = /\.table td\.empty\s*\{([^}]*)\}/.exec(media)?.[1] ?? '';
    expect(rule).toMatch(/text-align:\s*center;/);
    expect(rule).toMatch(/font-weight:\s*inherit;/);
    expect(media.indexOf('.table td.empty')).toBeGreaterThan(media.indexOf('.table td:first-child'));
    expect(media.indexOf('.table td.empty')).toBeGreaterThan(media.lastIndexOf('text-align: left'));
  });
});

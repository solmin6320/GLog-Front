import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable } from '../DataTable';
import { LoadMore } from './LoadMore';

describe('LoadMore', () => {
  it('더 있으면 [더 보기]', async () => {
    const onLoadMore = vi.fn();
    render(<LoadMore hasMore loading={false} onLoadMore={onLoadMore} />);
    await userEvent.click(screen.getByRole('button', { name: '더 보기' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('불러오는 중엔 버튼을 막고 라벨은 그대로', () => {
    render(<LoadMore hasMore loading onLoadMore={() => {}} />);
    const btn = screen.getByRole('button', { name: '더 보기' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('오류 → 문구 + [다시 시도]', async () => {
    const onLoadMore = vi.fn();
    render(<LoadMore hasMore loading={false} error onLoadMore={onLoadMore} />);
    expect(screen.getByRole('alert')).toHaveTextContent('불러오지 못했어요.');
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('끝 → 기본 문구', () => {
    render(<LoadMore hasMore={false} loading={false} onLoadMore={() => {}} />);
    expect(screen.getByText('여기까지예요.')).toBeInTheDocument();
  });

  it('끝 → endText', () => {
    render(<LoadMore hasMore={false} loading={false} onLoadMore={() => {}} endText="모든 글을 봤어요." />);
    expect(screen.getByText('모든 글을 봤어요.')).toBeInTheDocument();
  });

  it('endText=null이면 아무것도 안 그린다', () => {
    const { container } = render(<LoadMore hasMore={false} loading={false} onLoadMore={() => {}} endText={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('LoadMore — 마지막 [더 보기] 뒤의 초점 (흐름문구 38-6)', () => {
  type Kind = 'link' | 'plain' | 'table';
  /** 서버가 답하는 때를 시험이 정하는 목록. answer(줄 수, 더 있나) · fail() */
  function setup(kind: Kind = 'link', { boxed = false } = {}) {
    let set!: (s: { rows: number; hasMore: boolean; loading: boolean; error?: boolean; top?: string }) => void;
    function List() {
      const [s, setS] = useState<Parameters<typeof set>[0]>({ rows: 2, hasMore: true, loading: false });
      set = (next) => act(() => setS(next));
      const names = [...(s.top ? [s.top] : []), ...Array.from({ length: s.rows }, (_, i) => `줄 ${i + 1}`)];
      const more = <LoadMore hasMore={s.hasMore} loading={s.loading} error={s.error} onLoadMore={() => setS((v) => ({ ...v, loading: true, error: false }))} endText={null} />;
      return (
        <>
          {kind === 'table' ? (
            <DataTable columns={[{ key: 'n', header: '이름', render: (n: string) => <a href="#row">{n}</a> }]} rows={names} rowKey={(n) => n} />
          ) : (
            <ul aria-label="목록">
              {names.map((n) => (
                <li key={n}>
                  {kind === 'link' ? <a href="#row">{n}</a> : n}
                  <ul aria-label="태그">
                    <li>태그</li>
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <p>각주</p>
          {boxed ? <div>{more}</div> : more}
          <input aria-label="댓글" />
        </>
      );
    }
    render(<List />);
    return {
      answer: (rows: number, hasMore: boolean, top?: string) => set({ rows, hasMore, loading: false, top }),
      fail: () => set({ rows: 2, hasMore: true, loading: false, error: true }),
    };
  }
  const press = async () => {
    screen.getByRole('button').focus();
    await userEvent.keyboard('{Enter}');
  };

  it.each([false, true])('새로 나온 첫 줄의 링크로 간다. 화면은 움직이지 않는다 (상자 안: %s)', async (boxed) => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const t = setup('link', { boxed });
    await press();
    focus.mockClear();
    t.answer(4, false);
    expect(screen.getByRole('link', { name: '줄 3' })).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    focus.mockRestore();
  });

  it('링크가 없는 줄이면 줄 자체로', async () => {
    const t = setup('plain');
    await press();
    t.answer(3, false);
    expect(screen.getByText('줄 3')).toHaveFocus();
  });

  it('표는 링크가 있어도 줄로 — 칸을 처음부터 읽는다', async () => {
    const t = setup('table');
    await press();
    t.answer(3, false);
    expect(screen.getByRole('row', { name: '줄 3' })).toHaveFocus();
  });

  it('새 줄 없이 끝나면 마지막 줄로 — 받은 주가 앞 줄에 묶인 때', async () => {
    const t = setup('table');
    await press();
    t.answer(2, false);
    expect(screen.getByRole('row', { name: '줄 2' })).toHaveFocus();
  });

  it('위로 정렬되는 줄(고정 공지)이 함께 와도 버튼이 있던 자리의 새 줄로', async () => {
    const t = setup('table');
    await press();
    t.answer(3, false, '고정');
    expect(screen.getByRole('row', { name: '줄 3' })).toHaveFocus();
  });

  it('[더 보기]가 남아 있으면 초점도 그대로', async () => {
    const t = setup();
    await press();
    t.answer(4, true);
    expect(screen.getByRole('button', { name: '더 보기' })).toHaveFocus();
    await press();
    t.answer(5, false);
    expect(screen.getByRole('link', { name: '줄 5' })).toHaveFocus();
  });

  it('기다리는 사이 다른 곳으로 옮긴 초점은 빼앗지 않는다', async () => {
    const t = setup();
    await press();
    await userEvent.tab();
    t.answer(4, false);
    expect(screen.getByRole('textbox', { name: '댓글' })).toHaveFocus();
  });

  it('기다리는 사이 빈 곳을 눌러 초점을 놓았으면 옮기지 않는다', async () => {
    const t = setup();
    await press();
    act(() => screen.getByRole('button').blur());
    t.answer(4, false);
    expect(document.body).toHaveFocus();
  });

  it('실패하면 초점이 [다시 시도]에 남고, 다시 눌러 끝나면 새 첫 줄로', async () => {
    const t = setup();
    await press();
    t.fail();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: '더 보기' })).toHaveFocus();
    t.answer(3, false);
    expect(screen.getByRole('link', { name: '줄 3' })).toHaveFocus();
  });
});

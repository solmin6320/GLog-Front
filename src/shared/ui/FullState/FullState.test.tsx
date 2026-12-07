import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { FullState } from './FullState';

function renderAt(ui: React.ReactNode, path = '/x') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<p>HOME</p>} />
        <Route path="/posts" element={<p>POSTS</p>} />
        <Route path="*" element={ui} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FullState', () => {
  it.each([
    ['forbidden', '이 페이지에 들어올 권한이 없어요.', null, ['홈으로']],
    ['notFound', '찾는 내용이 없어요.', '삭제됐을 수 있어요.', ['뒤로']],
    ['server', '잠시 문제가 생겼어요.', '조금 뒤에 다시 시도해 주세요.', ['홈으로', '다시 시도']],
    ['network', '인터넷 연결을 확인해 주세요.', '연결된 뒤 다시 시도해 주세요.', ['홈으로', '다시 시도']],
    ['deleted', '삭제된 글이에요.', null, ['목록으로']],
  ] as const)('%s 기본 h1 · 보조 문장 · 버튼(순서대로)', (kind, title, body, actions) => {
    const { container } = renderAt(<FullState kind={kind} onRetry={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    if (body) expect(screen.getByText(body)).toBeInTheDocument();
    else expect(container.querySelector('section')?.children).toHaveLength(3);
    const controls = [...container.querySelectorAll('section a, section button')].map((el) => el.textContent);
    expect(controls).toEqual(actions);
  });

  it('버튼은 모두 테두리 — 채운 초록(primary)을 쓰지 않는다 (design-a 3-2절)', () => {
    for (const kind of ['forbidden', 'notFound', 'server', 'network', 'deleted'] as const) {
      const { container, unmount } = renderAt(<FullState kind={kind} onRetry={() => {}} />);
      for (const el of container.querySelectorAll('section a, section button')) expect(el.className).not.toMatch(/primary/);
      unmount();
    }
  });

  it('홈(/)에서는 server · network의 [홈으로]를 빼고 [다시 시도]만 (design-a 3-2절 버튼 예외)', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<FullState kind="server" onRetry={() => {}} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '홈으로' })).toBeNull();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('body={null}이면 기본 보조 문장을 그리지 않는다', () => {
    renderAt(<FullState kind="notFound" title="찾는 페이지가 없어요." body={null} />);
    expect(screen.queryByText('삭제됐을 수 있어요.')).toBeNull();
  });

  it('server [다시 시도] → onRetry', async () => {
    const onRetry = vi.fn();
    renderAt(<FullState kind="server" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('notFound [뒤로] — 히스토리가 없으면 홈으로', async () => {
    renderAt(<FullState kind="notFound" />);
    await userEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(screen.getByText('HOME')).toBeInTheDocument();
  });

  it('deleted [목록으로] → 게시판', async () => {
    renderAt(<FullState kind="deleted" />);
    await userEvent.click(screen.getByRole('link', { name: '목록으로' }));
    expect(screen.getByText('POSTS')).toBeInTheDocument();
  });

  it('title · body · action으로 덮어쓴다', () => {
    renderAt(<FullState kind="forbidden" title="팀원만 볼 수 있어요." body="팀에 들어오면 볼 수 있어요." action={<button>팀 찾기</button>} />);
    expect(screen.getByRole('heading', { name: '팀원만 볼 수 있어요.' })).toBeInTheDocument();
    expect(screen.getByText('팀에 들어오면 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '팀 찾기' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '홈으로' })).toBeNull();
  });
});

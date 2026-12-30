import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useDocumentTitle } from '@/shared/lib/documentTitle';
import { PageTitle } from '../PageTitle';
import { FullState, type FullStateKind } from './FullState';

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

describe('FullState 그림 (design-a visual 13절 10 · 11항, B 선 그림)', () => {
  it.each([
    ['notFound', 'emptyPot'],
    ['deleted', 'missing'],
    ['forbidden', 'fence'],
    ['server', 'wilted'],
    ['network', 'cut'],
  ] as const)('%s 기본 그림은 %s — 장식이라 aria-hidden · focusable=false', (kind, art) => {
    const { container } = renderAt(<FullState kind={kind} onRetry={() => {}} />);
    const svgs = container.querySelectorAll('section svg[data-art]');
    expect(svgs).toHaveLength(1);
    const svg = svgs[0];
    expect(svg).toHaveAttribute('data-art', art);
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveAttribute('viewBox', '0 0 160 120');
    // 제목 앞, 섹션 맨 처음에 둔다(지금까지의 아이콘 원 자리)
    expect(container.querySelector('section')?.firstElementChild).toBe(svg);
    // 그림 안 글자 · 이름 없음 (13절 9항)
    expect(svg?.querySelector('text, title, desc')).toBeNull();
    expect(svg).not.toHaveAttribute('role');
  });

  it('art를 주면 종류별 기본 그림보다 이긴다 — 로그인 취소(server 빌림) = 씨앗 (13절 3항 (나))', () => {
    const { container } = renderAt(<FullState kind="server" art="seed" title="로그인이 취소됐어요." onRetry={() => {}} />);
    expect(container.querySelector('section svg')).toHaveAttribute('data-art', 'seed');
    expect(screen.getByRole('heading', { level: 1, name: '로그인이 취소됐어요.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });

  it('아이콘 원은 더 없다 — 그림 말고 다른 svg · 원 자리가 없다', () => {
    const { container } = renderAt(<FullState kind="forbidden" />);
    expect(container.querySelectorAll('section svg')).toHaveLength(1);
    expect(container.querySelectorAll('section [aria-hidden="true"]')).toHaveLength(1);
  });
});

/** 화면 쪽: 화면 제목(useDocumentTitle) + (있으면) PageTitle h1 + 본문 자리의 상태 */
function Screen({ kind, pageTitle = false }: { kind: FullStateKind | null; pageTitle?: boolean }) {
  useDocumentTitle('글 수정');
  return (
    <>
      {pageTitle ? <PageTitle title="개인 면제 요청" /> : null}
      {kind ? <FullState kind={kind} onRetry={() => {}} /> : <p>본문</p>}
    </>
  );
}

describe('FullState 탭 제목 (화면정의서 3-2 · QA 12-09 M8-1 · M8-2)', () => {
  it.each([
    ['forbidden', '권한 없음 · 잔디로그'],
    ['notFound', '페이지를 찾을 수 없음 · 잔디로그'],
    ['server', '잠시 문제가 생겼어요 · 잔디로그'],
    ['network', '연결 확인 필요 · 잔디로그'],
  ] as const)('%s → 탭 제목 "%s" — 화면 제목보다 앞선다', (kind, title) => {
    renderAt(<Screen kind={kind} />);
    expect(document.title).toBe(title);
  });

  it('삭제된 글(deleted)은 3-2 상태가 아니라 화면 제목을 그대로 둔다', () => {
    renderAt(<Screen kind="deleted" />);
    expect(document.title).toBe('글 수정 · 잔디로그');
  });

  it('상태가 풀리면(다시 시도 성공 등) 화면 제목으로 돌아온다', () => {
    const { rerender } = renderAt(<Screen kind="server" />);
    expect(document.title).toBe('잠시 문제가 생겼어요 · 잔디로그');
    rerender(
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route path="*" element={<Screen kind={null} />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(document.title).toBe('글 수정 · 잔디로그');
  });

  it('docTitle로 덮어쓰고, null이면 탭 제목을 건드리지 않는다', () => {
    const a = renderAt(<FullState kind="server" docTitle="로그인 실패" />);
    expect(document.title).toBe('로그인 실패 · 잔디로그');
    a.unmount();
    document.title = '그대로';
    renderAt(<FullState kind="server" docTitle={null} />);
    expect(document.title).toBe('그대로');
  });
});

/** jsdom은 outline을 계산하지 않아 파일을 글자로 본다. 보이는 모양은 브라우저에서 잰다 */
it.each(['FullState', 'EmptyState'])('%s: 초점을 옮겨 둔 제목에 테두리를 그리지 않는다. 제목에만 걸린다 (시각규격 37절 10항)', async (name) => {
  const fsModule = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
  const css = readFileSync(`src/shared/ui/${name}/${name}.module.css`, 'utf8');
  expect(css).toMatch(/^\.title:focus \{\s*outline: none;\s*\}/m);
  expect(css.match(/outline/g)).toHaveLength(1);
});

describe('FullState 제목 단계 — h1은 한 화면에 하나 (QA 12-09 M8-2)', () => {
  it('같은 화면에 PageTitle h1이 있으면 상태 제목은 h2다', () => {
    renderAt(<Screen kind="server" pageTitle />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['개인 면제 요청']);
    expect(screen.getByRole('heading', { level: 2, name: '잠시 문제가 생겼어요.' })).toBeInTheDocument();
  });

  it('화면 제목 h1이 없으면(본문 전체를 바꾸는 경우) 상태 제목이 h1이다', () => {
    renderAt(<Screen kind="forbidden" />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['이 페이지에 들어올 권한이 없어요.']);
  });
});

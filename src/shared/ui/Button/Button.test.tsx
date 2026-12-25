import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from './Button';

// 버튼 로딩 점 3개 (design-a visual 10-1절, 사용자 요청 2026-12-08)
describe('Button loading', () => {
  it('로딩 중에도 접근 가능한 이름이 그대로이고, aria-disabled · aria-busy가 바로 걸린다', () => {
    render(
      <Button variant="primary" icon="pencil" loading>
        저장
      </Button>,
    );
    const btn = screen.getByRole('button', { name: '저장' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveClass('busy');
  });

  it('라벨 · 아이콘은 DOM에 그대로 두고, 점 3개는 화면 읽기에서 숨긴 겹침 층에 그린다(폭 · 높이 유지)', () => {
    const { container, rerender } = render(<Button icon="pencil">저장</Button>);
    const content = container.querySelector('.content');
    expect(content).toHaveTextContent('저장');
    expect(container.querySelector('[data-loading-dots]')).toBeNull();

    rerender(
      <Button icon="pencil" loading>
        저장
      </Button>,
    );
    // 같은 라벨 요소가 그대로 남는다 — 자리를 차지하므로 폭이 바뀌지 않는다
    expect(container.querySelector('.content')).toBe(content);
    expect(content?.querySelector('svg')).not.toBeNull();
    const layer = container.querySelector('.busyDots');
    const dots = layer?.querySelector('[data-loading-dots]');
    expect(dots).toHaveAttribute('aria-hidden', 'true');
    expect(dots?.querySelectorAll('i')).toHaveLength(3);
  });

  it.each([
    ['xs', 'sm'],
    ['sm', 'sm'],
    ['md', 'md'],
    ['lg', 'md'],
  ] as const)('버튼 %s → 점 크기 %s', (size, dots) => {
    const { container } = render(
      <Button size={size} loading>
        저장
      </Button>,
    );
    expect(container.querySelector('[data-loading-dots]')).toHaveAttribute('data-loading-dots', dots);
  });

  it('로딩이 아니면 aria-busy가 없고 누를 수 있다', () => {
    render(<Button>저장</Button>);
    const btn = screen.getByRole('button', { name: '저장' });
    expect(btn).toBeEnabled();
    expect(btn).not.toHaveAttribute('aria-busy');
    expect(btn).not.toHaveAttribute('aria-disabled');
  });

  // 서버가 거절한 뒤 초점이 body로 떨어지던 것 (front-a 2026-12-24 일 8)
  it('누른 뒤 처리 중이 돼도 초점이 버튼에 남는다 — 부르는 쪽이 disabled를 함께 줘도', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Button>저장</Button>);
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveFocus();
    rerender(
      <Button loading disabled>
        저장
      </Button>,
    );
    expect(screen.getByRole('button')).toBeEnabled();
    expect(screen.getByRole('button')).toHaveFocus();
    rerender(<Button>저장</Button>);
    expect(screen.getByRole('button')).toHaveFocus();
  });

  it('처리 중에 다시 누르거나 Enter · Space를 눌러도 onClick도 폼 제출도 없다', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading onClick={onClick}>
          등록
        </Button>
      </form>,
    );
    const btn = screen.getByRole('button');
    await user.click(btn);
    await user.keyboard('{Enter} ');
    expect(fireEvent.click(btn)).toBe(false); // preventDefault → 브라우저의 Enter 제출(기본 버튼 누름)도 막힌다
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('aria-disabled만 주면 누를 수 있다', async () => {
    const onClick = vi.fn();
    render(
      <Button aria-disabled onClick={onClick}>
        등록
      </Button>,
    );
    await userEvent.setup().click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveAttribute('aria-disabled', 'true');
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

// 아이콘 회전 처리 중 (design-a visual 14절 V4, 사용자 결정 2026-12-12 — 잔디 [새로고침])
describe('Button loadingStyle', () => {
  it('기본(속성 없음)은 지금 그대로 점 3개이고 아이콘은 돌지 않는다 — 다른 버튼은 바뀌지 않는다', () => {
    const { container } = render(
      <Button icon="refresh" loading>
        저장
      </Button>,
    );
    expect(container.querySelectorAll('[data-loading-dots] i')).toHaveLength(3);
    expect(container.querySelector('svg')).not.toHaveClass('spinIcon');
    expect(container.querySelector('button')).not.toHaveClass('spinMode');
  });

  it("'spin' + icon: 점 묶음 없이 아이콘에 회전 클래스, aria-disabled · aria-busy는 바로, 이름과 보이는 라벨은 그대로", () => {
    const { container } = render(
      <Button variant="outline" size="xs" icon="refresh" loading loadingStyle="spin">
        새로고침
      </Button>,
    );
    const btn = screen.getByRole('button', { name: '새로고침' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveClass('busy', 'spinMode'); // .busy = 흐리지 않음 · 커서 progress, .spinMode = 라벨 숨김 끔
    expect(container.querySelector('[data-loading-dots]')).toBeNull();
    expect(container.querySelector('.busyDots')).toBeNull();
    const svg = container.querySelector('.content svg');
    expect(svg).toHaveClass('spinIcon');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.content')).toHaveTextContent('새로고침');
  });

  it("'spin'이어도 로딩이 아니면 아이콘은 돌지 않고 누를 수 있다", () => {
    const { container } = render(
      <Button icon="refresh" loadingStyle="spin">
        새로고침
      </Button>,
    );
    expect(screen.getByRole('button', { name: '새로고침' })).toBeEnabled();
    expect(container.querySelector('svg')).not.toHaveClass('spinIcon');
    expect(container.querySelector('button')).not.toHaveClass('spinMode');
  });

  it("'spin'인데 icon이 없으면 돌릴 것이 없어 점 3개로 그린다(14절 4항)", () => {
    const { container } = render(
      <Button loading loadingStyle="spin">
        새로고침
      </Button>,
    );
    expect(container.querySelectorAll('[data-loading-dots] i')).toHaveLength(3);
    expect(container.querySelector('button')).not.toHaveClass('spinMode');
  });

  // jsdom은 CSS를 계산하지 않고 vitest는 CSS 모듈을 처리하지 않아 파일을 직접 읽는다(Toast.test.tsx와 같은 방법).
  it('회전 규칙: 300ms 뒤 0.8s linear 시계 방향 무한, reduce면 2.4s, spin일 때 라벨 숨김 없음', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    const css = readFileSync('src/shared/ui/Button/Button.module.css', 'utf8'); // 저장소 뿌리 기준
    expect(/\.busy\.spinMode \.content\s*\{([^}]*)\}/.exec(css)?.[1]).toMatch(/animation:\s*none\s*;/);
    expect(/\.spinIcon\s*\{([^}]*)\}/.exec(css)?.[1]).toMatch(/animation:\s*iconSpin 0\.8s linear 300ms infinite\s*;/);
    expect(css).toMatch(/@keyframes iconSpin\s*\{\s*to\s*\{\s*transform:\s*rotate\(360deg\)\s*;/);
    const reduce = /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.spinIcon\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(reduce).toMatch(/animation-duration:\s*2\.4s\s*;/);
    expect(reduce).not.toMatch(/animation:\s*none/);
  });
});

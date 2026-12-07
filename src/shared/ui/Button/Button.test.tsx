import { render, screen } from '@testing-library/react';
import { Button } from './Button';

// 버튼 로딩 점 3개 (design-a visual 10-1절, 사용자 요청 2026-12-08)
describe('Button loading', () => {
  it('로딩 중에도 접근 가능한 이름이 그대로이고, disabled · aria-busy가 바로 걸린다', () => {
    render(
      <Button variant="primary" icon="pencil" loading>
        저장
      </Button>,
    );
    const btn = screen.getByRole('button', { name: '저장' });
    expect(btn).toBeDisabled();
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
  });
});

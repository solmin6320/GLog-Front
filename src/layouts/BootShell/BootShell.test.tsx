import { render, screen } from '@testing-library/react';
import { tokenStore } from '@/shared/api/tokenStore';
import { BootShell } from './BootShell';

// QA 2-3: 로딩 중에는 index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (가짜 조작 요소 없음)
describe('BootShell', () => {
  it('로고 바 + 읽기 도구용 "불러오는 중이에요." — 버튼 · 링크는 없다', () => {
    const { container } = render(<BootShell />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('잔디로그');
    expect(status).toHaveTextContent('불러오는 중이에요.');
    expect(container.querySelectorAll('a, button')).toHaveLength(0);
  });

  it('토큰이 있으면 앱 헤더의 로고 자리(app), 없으면 Bare 자리', () => {
    const { unmount } = render(<BootShell />);
    expect(screen.getByRole('status')).not.toHaveClass('app');
    unmount();
    tokenStore.set('test.plain');
    render(<BootShell />);
    expect(screen.getByRole('status')).toHaveClass('app');
  });
});

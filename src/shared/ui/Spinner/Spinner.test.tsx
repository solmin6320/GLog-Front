import { render, screen } from '@testing-library/react';
import { Spinner } from './Spinner';

// AU-02 로그인 처리 중: 버튼 로딩과 같은 점 3개(page 크기) + 문구 (design-a visual 10-1절)
describe('Spinner', () => {
  it('role=status에 문구를 읽고, 점 3개는 장식으로 숨긴다', () => {
    const { container } = render(<Spinner label="로그인하는 중이에요" />);
    expect(screen.getByRole('status')).toHaveTextContent('로그인하는 중이에요');
    const dots = container.querySelector('[data-loading-dots]');
    expect(dots).toHaveAttribute('data-loading-dots', 'page');
    expect(dots).toHaveAttribute('aria-hidden', 'true');
    expect(dots?.querySelectorAll('i')).toHaveLength(3);
  });
});

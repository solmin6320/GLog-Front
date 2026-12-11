import { render, screen } from '@testing-library/react';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('색 · 아이콘 · 글자', () => {
    const { container } = render(<StatusBadge kind="judgment" status="FAIL" context="profile" />);
    // 글자는 domain/badges.ts가 정한다(QA 12-08 C2로 프로필도 '미달' — front-b 06856cc). 이 테스트는 색 · 아이콘만 본다
    expect(screen.getByText(/^미달/)).toHaveAttribute('data-tone', 'bad');
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('모르는 값이면 아무것도 안 그린다', () => {
    const { container } = render(<StatusBadge kind="teamRole" role="MEMBER" />);
    expect(container).toBeEmptyDOMElement();
  });
});

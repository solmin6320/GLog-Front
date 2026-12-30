import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('titleRef를 주지 않으면 제목은 지금처럼 초점을 받지 않는 <p>다', () => {
    const { container } = render(<EmptyState inset icon="chat" title="없어요." body="설명" />);
    const title = screen.getByText('없어요.');
    expect(title.outerHTML).toBe('<p class="title">없어요.</p>');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('[tabindex]')).toBeNull();
  });

  it('titleRef를 주면 초점을 받을 수 있는 h2이고 모양을 정하는 클래스는 같다', () => {
    const ref = createRef<HTMLHeadingElement>();
    render(<EmptyState title="채널이 삭제됐어요." titleRef={ref} />);
    const title = screen.getByRole('heading', { level: 2, name: '채널이 삭제됐어요.' });
    expect(title).toBe(ref.current);
    expect(title).toHaveClass('title', { exact: true });
    ref.current!.focus();
    expect(title).toHaveFocus();
  });
});

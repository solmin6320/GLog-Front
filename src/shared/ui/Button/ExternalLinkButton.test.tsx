import { render, screen } from '@testing-library/react';
import { ExternalLinkButton } from './ExternalLinkButton';

describe('ExternalLinkButton', () => {
  it('새 탭 바깥 링크 + 읽기 이름에 "새 탭에서 열려요"', () => {
    render(<ExternalLinkButton href="https://github.com/settings/profile">GitHub에서 바꾸기</ExternalLinkButton>);
    // jsdom은 요소 경계에 공백을 넣어 계산한다(브라우저는 inline이면 붙인다) → 공백 하나는 허용
    const a = screen.getByRole('link', { name: /^GitHub에서 바꾸기 ?, 새 탭에서 열려요$/ });
    expect(a).toHaveAttribute('href', 'https://github.com/settings/profile');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('남이 적은 주소는 nofollow를 더한다', () => {
    render(
      <ExternalLinkButton href="https://example.com/" nofollow>
        example.com
      </ExternalLinkButton>,
    );
    expect(screen.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });
});

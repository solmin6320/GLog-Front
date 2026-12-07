import { render } from '@testing-library/react';
import { PageContainer } from './PageContainer';

// QA 2-7: 경로 표시 줄이 그 화면 본문 폭(AppLayout .shell:has([data-page-width]))을 따라 같은 시작선을 쓴다
describe('PageContainer', () => {
  it.each(['md', 'lg', 'xl'] as const)('width=%s → data-page-width', (width) => {
    const { container } = render(<PageContainer width={width}>본문</PageContainer>);
    expect(container.firstElementChild).toHaveAttribute('data-page-width', width);
  });

  it('기본 폭은 lg', () => {
    const { container } = render(<PageContainer>본문</PageContainer>);
    expect(container.firstElementChild).toHaveAttribute('data-page-width', 'lg');
  });
});

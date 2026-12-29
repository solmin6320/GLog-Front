import { render } from '@testing-library/react';
import { CountBadge } from './CountBadge';

describe('CountBadge', () => {
  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
    [1234, '99+'],
  ])('%i → %s, 읽지 않는다', (count, text) => {
    const { container } = render(<CountBadge count={count} />);
    expect(container.firstElementChild).toHaveTextContent(text);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it.each([0, null, undefined])('%s이면 그리지 않는다', (count) => {
    expect(render(<CountBadge count={count} />).container).toBeEmptyDOMElement();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { UpdateNotice } from './UpdateNotice';

const toastBottom = () => document.documentElement.style.getPropertyValue('--toast-bottom');

// 시각규격 28-2절 · 흐름문구 41-21 ③ ⑦
describe('UpdateNotice', () => {
  it('알림 자리는 늘 있고, 나타날 때 글이 찬다. 초점은 옮기지 않는다', () => {
    const { rerender } = render(<UpdateNotice shown={false} onUpdate={() => undefined} />);
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<UpdateNotice shown onUpdate={() => undefined} />);
    expect(screen.getByRole('status')).toBe(status); // 같은 자리라야 읽는다
    expect(status).toHaveTextContent('새 내용이 있어요.');
    expect(document.body).toHaveFocus();
  });

  it('버튼은 [새로고침]이고, 처리 중에는 한 번만 눌린다', () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<UpdateNotice shown onUpdate={onUpdate} />);
    const button = screen.getByRole('button', { name: '새로고침, 새 내용으로 바꿔요' });
    expect(button).toHaveTextContent('새로고침');
    fireEvent.click(button);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    rerender(<UpdateNotice shown busy onUpdate={onUpdate} />);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('있는 동안만 토스트를 위로 올린다', () => {
    const { rerender } = render(<UpdateNotice shown onUpdate={() => undefined} />);
    expect(toastBottom()).not.toBe('');
    rerender(<UpdateNotice shown={false} onUpdate={() => undefined} />);
    expect(toastBottom()).toBe('');
  });
});

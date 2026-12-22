import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { CheckCard } from './CheckCard';

const card = (name: string) => screen.getByRole('checkbox', { name }).closest('label')!;

function Harness() {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div role="group" aria-label="팀">
      {['백엔드 스터디', '프론트 같이 하기', '토요 모각코'].map((t) => (
        <CheckCard
          key={t}
          title={t}
          checked={picked.includes(t)}
          disabled={t === '토요 모각코'}
          onChange={(on) => setPicked((p) => (on ? [...p, t] : p.filter((v) => v !== t)))}
        />
      ))}
    </div>
  );
}

describe('CheckCard', () => {
  it('카드 어디를 눌러도 켜고 끄며, 여럿을 함께 고른다', async () => {
    render(<Harness />);
    const [a, b] = screen.getAllByRole('checkbox');
    await userEvent.click(card('백엔드 스터디'));
    await userEvent.click(screen.getByText('프론트 같이 하기'));
    expect(a).toBeChecked();
    expect(b).toBeChecked();
    expect(card('백엔드 스터디')).toHaveClass('on');
    expect(card('백엔드 스터디').querySelector('.chk svg')).toHaveAttribute('width', '13');
    await userEvent.click(card('백엔드 스터디'));
    expect(a).not.toBeChecked();
    expect(b).toBeChecked();
    expect(card('백엔드 스터디')).not.toHaveClass('on');
    expect(card('백엔드 스터디').querySelector('.chk svg')).toBeNull();
  });

  it('키보드: Tab은 줄마다 멈추고 끈 줄은 건너뛰며, Space로 바꾼다', async () => {
    render(
      <>
        <Harness />
        <button type="button">초대</button>
      </>,
    );
    const [a, b] = screen.getAllByRole('checkbox');
    await userEvent.tab();
    expect(a).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(a).toBeChecked();
    await userEvent.tab();
    expect(b).toHaveFocus();
    expect(b).not.toBeChecked();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: '초대' })).toHaveFocus();
  });

  it('고를 수 없는 줄(결과 없음)은 흐린 카드이고 눌러도 바뀌지 않는다', async () => {
    const onChange = vi.fn();
    render(<CheckCard title="알고리즘 모임 · 초대 대기 중" checked={false} disabled onChange={onChange} />);
    expect(screen.getByRole('checkbox', { name: '알고리즘 모임 · 초대 대기 중' })).toBeDisabled();
    expect(card('알고리즘 모임 · 초대 대기 중')).toHaveClass('disabled');
    await userEvent.click(screen.getByText('알고리즘 모임 · 초대 대기 중'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('결과가 붙은 끈 줄은 흐리게 하지 않고, 결과 글자는 이름이 아니라 설명으로 읽힌다', () => {
    render(
      <>
        <CheckCard title="보낸 팀" checked disabled onChange={() => {}} result={{ tone: 'ok', text: '초대를 보냈어요.' }} />
        <CheckCard title="못 보낸 팀" checked={false} disabled onChange={() => {}} result={{ tone: 'no', text: '없어진 팀이에요.' }} />
      </>,
    );
    const sent = screen.getByRole('checkbox', { name: '보낸 팀' });
    expect(sent).toBeChecked();
    expect(sent).toBeDisabled();
    expect(sent).toHaveAccessibleDescription('초대를 보냈어요.');
    expect(card('보낸 팀')).toHaveClass('done', 'sent');
    expect(card('보낸 팀')).not.toHaveClass('disabled');
    expect(card('보낸 팀')).not.toHaveClass('on');

    expect(screen.getByRole('checkbox', { name: '못 보낸 팀' })).toHaveAccessibleDescription('없어진 팀이에요.');
    expect(card('못 보낸 팀')).toHaveClass('done');
    expect(card('못 보낸 팀')).not.toHaveClass('sent');
    expect(card('못 보낸 팀').querySelector('.chk svg')).toBeNull();
  });

  it('막힌 줄(결과 + 켬)은 고른 카드 그대로 다시 고를 수 있다', async () => {
    const onChange = vi.fn();
    render(<CheckCard title="막힌 팀" checked onChange={onChange} result={{ tone: 'no', text: '보내지 못했어요.' }} />);
    expect(card('막힌 팀')).toHaveClass('on');
    expect(card('막힌 팀')).not.toHaveClass('done');
    await userEvent.click(card('막힌 팀'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('보내는 중(busy)에는 잠그되 고른 모양을 지키고 흐리게 하지 않는다', async () => {
    const onChange = vi.fn();
    render(<CheckCard title="보내는 팀" checked busy onChange={onChange} />);
    expect(screen.getByRole('checkbox', { name: '보내는 팀' })).toBeDisabled();
    expect(card('보내는 팀')).toHaveClass('on');
    expect(card('보내는 팀')).not.toHaveClass('disabled');
    await userEvent.click(card('보내는 팀'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ref로 실제 체크박스에 커서를 옮긴다', () => {
    const ref = createRef<HTMLInputElement>();
    render(<CheckCard ref={ref} title="첫 팀" checked={false} onChange={() => {}} />);
    ref.current!.focus();
    expect(screen.getByRole('checkbox', { name: '첫 팀' })).toHaveFocus();
  });
});

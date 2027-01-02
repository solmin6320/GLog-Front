import { render, screen, within } from '@testing-library/react';
import { PeriodImpact } from './ImpactSummary';
import type { PeriodPreview } from './model';

type Change = PeriodPreview['changes'][number];
let id = 0;
const change = (nickname: string, o: Partial<Change> = {}): Change => ({
  member: { id: String((id += 1)), nickname },
  warningCountBefore: 0,
  warningCountAfter: 0,
  penaltyChange: 'NONE',
  affectedWeekCount: 1,
  frozenByFulfillment: false,
  ...o,
});
const show = (changes: Change[]) => {
  render(<PeriodImpact p={{ weekStart: '2026-12-14', isRetroactive: true, basis: null, affectedMemberCount: changes.length, changes }} />);
  return within(screen.getByRole('region', { name: '재계산 미리보기' }));
};
const names = () => screen.queryAllByRole('term').map((t) => t.textContent);

// QA 2027-01-02 RS-2: 서버는 판정이 바뀌는 회원을 모두 준다. 경고 수나 벌칙 대상이 그대로인 회원은 세지 않는다
describe('면제 기간 미리보기', () => {
  it('모두 그대로면 바뀌는 회원이 없다고 한다', () => {
    const box = show([change('가'), change('나')]);
    expect(box.getByText('판정이 바뀌는 회원 2명')).toBeInTheDocument();
    expect(box.getByText('경고 수나 벌칙 대상이 바뀌는 회원은 없어요.')).toBeInTheDocument();
    expect(names()).toEqual([]);
  });

  it('경고 수나 벌칙 대상이 바뀌는 회원만 세고 보인다', () => {
    const box = show([change('그대로'), change('경고', { warningCountBefore: 2, warningCountAfter: 1 }), change('벌칙', { warningCountBefore: 3, warningCountAfter: 3, penaltyChange: 'RELEASE' })]);
    expect(box.getByText('그중 경고 수나 벌칙 대상이 바뀌는 회원 2명')).toBeInTheDocument();
    expect(names()).toEqual(['경고', '벌칙']);
  });

  it('보류로 비교할 수 없는 회원은 줄만 남기고 세지 않는다', () => {
    const box = show([change('보류', { warningCountBefore: null, warningCountAfter: null })]);
    expect(box.getByText('경고 수나 벌칙 대상이 바뀌는 회원은 없어요.')).toBeInTheDocument();
    expect(names()).toEqual(['보류']);
  });

  it('이미 이행한 벌칙 안내는 경고가 그대로인 회원 때문이어도 남는다', () => {
    const box = show([change('이행', { frozenByFulfillment: true })]);
    expect(box.getByText(/이미 벌칙을 이행한/)).toBeInTheDocument();
  });
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeriodImpact } from './ImpactSummary';
import type { PeriodPreview } from './model';

type Change = PeriodPreview['changes'][number];
const OLD = '2026-12-14';
const NEW = '2026-12-21';
let id = 0;
const change = (nickname: string, o: Partial<Change> = {}): Change => ({
  member: { id: String((id += 1)), nickname },
  judgments: [{ weekStart: OLD, before: 'EXEMPT', after: 'PASS' }],
  warningCountBefore: 0,
  warningCountAfter: 0,
  penaltyChange: 'NONE',
  frozenByFulfillment: false,
  ...o,
});
const onHold = { warningCountBefore: null, warningCountAfter: null };
const show = (changes: Change[], { from = OLD, to, ...kept }: { from?: string | undefined; to?: string; keptNotJudged?: number; keptPersonal?: number } = {}) => {
  render(<PeriodImpact from={from} to={to} p={{ isRetroactive: true, basis: null, keptNotJudged: 0, keptPersonal: 0, ...kept, changes }} />);
  return within(screen.getByRole('region', { name: '재계산 미리보기' }));
};
const names = () => screen.queryAllByRole('term').map((t) => t.firstChild?.textContent);

// QA 2027-01-02 RS-2: 서버는 판정이 바뀌는 회원을 모두 준다. 경고 수나 벌칙 대상이 그대로인 회원은 세지 않는다
describe('면제 기간 미리보기', () => {
  it('모두 그대로면 바뀌는 회원이 없다고 하고, 눌러야 이름과 판정을 편다', async () => {
    const box = show([change('가'), change('나')]);
    expect(box.getByText('판정이 바뀌는 회원 2명')).toBeInTheDocument();
    expect(box.getByText('경고 수나 벌칙 대상이 바뀌는 회원은 없어요.')).toBeInTheDocument();
    expect(names()).toEqual([]);

    const more = box.getByRole('button', { name: '경고가 그대로인 회원 2명 보기' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(names()).toEqual(['가', '나']);
    expect(box.getAllByText('면제 → 통과')).toHaveLength(2);
    expect(box.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('경고 수나 벌칙 대상이 바뀌는 회원만 센다. 벌칙 대상이 되는 회원이 맨 위다', () => {
    const box = show([
      change('그대로'),
      change('경고', { warningCountBefore: 1, warningCountAfter: 0 }),
      change('해제', { warningCountBefore: 3, warningCountAfter: 3, penaltyChange: 'RELEASE' }),
      change('진입', { warningCountBefore: 2, warningCountAfter: 3, penaltyChange: 'ENTER', judgments: [{ weekStart: OLD, before: 'EXEMPT', after: 'FAIL' }] }),
    ]);
    expect(box.getByText('경고 수나 벌칙 대상이 바뀌는 회원 3명')).toBeInTheDocument();
    expect(box.getByText('새로 벌칙 대상이 되는 회원이 1명 있어요.')).toBeInTheDocument();
    expect(box.getByText('통과로 3명 · 미달로 1명')).toBeInTheDocument();
    expect(names()).toEqual(['진입', '경고', '해제']);
  });

  it('보류로 비교할 수 없는 회원은 맨 아래에 줄만 남기고 세지 않는다', () => {
    const box = show([change('보류', onHold), change('경고', { warningCountBefore: 1, warningCountAfter: 0 }), change('그대로')]);
    expect(box.getByText('경고 수나 벌칙 대상이 바뀌는 회원 1명')).toBeInTheDocument();
    expect(box.getByRole('button', { name: '경고가 그대로인 회원 1명 보기' })).toBeInTheDocument();
    expect(names()).toEqual(['경고', '보류']);
  });

  it('이미 이행한 벌칙 안내는 경고가 그대로인 회원 때문이어도 남는다', () => {
    const box = show([change('이행', { frozenByFulfillment: true })]);
    expect(box.getByText('이미 벌칙을 이행한 주간이에요.')).toBeInTheDocument();
  });

  it('바뀌는 회원이 없고 면제로 남는 회원만 있으면 그 수만 말한다', () => {
    const box = show([], { keptNotJudged: 0, keptPersonal: 2 });
    expect(box.getByText('판정이 바뀌는 회원이 없어요.')).toBeInTheDocument();
    expect(box.getByText('면제로 남는 회원 2명: 개인 면제 2명')).toBeInTheDocument();
    expect(box.queryByText(/경고 수나 벌칙 대상/)).not.toBeInTheDocument();
    expect(box.queryByText(/돌아가요/)).not.toBeInTheDocument();
  });

  it('옮기기: 새 주에서만 바뀌면 앞의 주가 돌아간다고 하지 않는다', () => {
    const box = show([change('가', { judgments: [{ weekStart: NEW, before: 'PASS', after: 'EXEMPT' }] })], { to: NEW });
    expect(box.getByText('새 주는 면제가 돼요.')).toBeInTheDocument();
    expect(box.getByText('12/21 ~ 12/27 · 면제로 1명')).toBeInTheDocument();
  });
});

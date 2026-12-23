import { render, screen } from '@testing-library/react';
import { WeekStrip } from './WeekStrip';
import { type StripDay, stripDayText } from './strip';

const base = { hasRecord: false, verified: false, isToday: false, isFuture: false };
const WEEK: StripDay[] = [
  { ...base, date: '2026-09-28', grassLevel: 3, grassCount: 3, verified: true },
  { ...base, date: '2026-09-29', grassLevel: 1, grassCount: 1, hasRecord: true, recordCount: 1, verified: true },
  { ...base, date: '2026-09-30', grassLevel: 0, grassCount: 0 },
  { ...base, date: '2026-10-01', grassLevel: 0, grassCount: 0, isToday: true },
  { ...base, date: '2026-10-02', isFuture: true },
  { ...base, date: '2026-10-03', isFuture: true },
  { ...base, date: '2026-10-04', isFuture: true },
];

function squareFor(text: string) {
  const li = screen.getByText(text).closest('li, [role="listitem"]');
  const sq = li?.querySelector('.sq');
  if (!sq) throw new Error(`square not found for ${text}`);
  return sq as HTMLElement;
}

describe('WeekStrip', () => {
  it('칸마다 스크린리더 문구를 단다', () => {
    render(<WeekStrip days={WEEK} />);
    expect(screen.getByText('9월 29일 화요일, 기여 1회, 기록글 1개, 인증됨')).toBeInTheDocument();
    expect(screen.getByText('9월 30일 수요일, 기여 없음, 기록글 없음, 인증 안 됨')).toBeInTheDocument();
    expect(screen.getByText('10월 1일 목요일, 오늘, 기여 없음, 기록글 없음, 아직 인증 전')).toBeInTheDocument();
    expect(screen.getByText('10월 2일 금요일, 아직 오지 않은 날')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
  });

  it('오늘 · 미래 · 기록글 · 인증일 표시', () => {
    render(<WeekStrip days={WEEK} size={54} />);
    const today = squareFor('10월 1일 목요일, 오늘, 기여 없음, 기록글 없음, 아직 인증 전');
    expect(today).toHaveClass('today');
    expect(today).not.toHaveClass('future');

    const future = squareFor('10월 2일 금요일, 아직 오지 않은 날');
    expect(future).toHaveClass('future');
    expect(future.style.background).toBe('');

    const rec = squareFor('9월 29일 화요일, 기여 1회, 기록글 1개, 인증됨');
    expect(rec).toHaveClass('record');
    expect(rec.querySelector('.rc')).not.toBeNull();
    expect(rec.style.background).toBe('var(--h1)');

    const mon = squareFor('9월 28일 월요일, 기여 3회, 기록글 없음, 인증됨');
    expect(mon.querySelector('.rc')).toBeNull();
    // 인증일: 굵은 라벨 + 밑줄
    const monItem = mon.closest('li') as HTMLElement;
    expect(monItem.querySelector('.dl')).toHaveClass('on');
    expect(monItem.querySelector('.ul')).not.toHaveClass('off');
    const wedItem = squareFor('9월 30일 수요일, 기여 없음, 기록글 없음, 인증 안 됨').closest('li') as HTMLElement;
    expect(wedItem.querySelector('.ul')).toHaveClass('off');
    expect(wedItem.querySelector('.dl')).toHaveTextContent('수');
  });

  it('오늘 칸의 인증 안 됨(false)만 "아직 인증 전" — 지난 날 · true · null은 그대로 (H-01)', () => {
    const today = { ...base, date: '2026-10-01', grassLevel: 0, grassCount: 0, isToday: true };
    // T1
    expect(stripDayText(today)).toBe('10월 1일 목요일, 오늘, 기여 없음, 기록글 없음, 아직 인증 전');
    // T2
    expect(stripDayText({ ...base, date: '2026-09-30', grassLevel: 0, grassCount: 0 })).toBe(
      '9월 30일 수요일, 기여 없음, 기록글 없음, 인증 안 됨',
    );
    // T3
    expect(stripDayText({ ...today, hasRecord: true, recordCount: 1, verified: true })).toMatch(/, 인증됨$/);
    expect(stripDayText({ ...today, hasGrass: null, grassLevel: null, grassCount: null, verified: null })).toMatch(
      /, 인증 알 수 없음$/,
    );
  });

  it('단계를 모르는 지난 주는 fallbackLevel로 칠한다 (M-17)', () => {
    const days: StripDay[] = [
      { ...base, date: '2026-09-21', grassLevel: null, grassCount: 2, verified: true },
      { ...base, date: '2026-09-22', grassLevel: null, grassCount: null },
    ];
    const { rerender } = render(<WeekStrip days={days} />);
    expect(squareFor('9월 21일 월요일, 기여 2회, 기록글 없음, 인증됨')).toHaveAttribute('data-level', '3');
    expect(squareFor('9월 22일 화요일, 기여 없음, 기록글 없음, 인증 안 됨')).toHaveAttribute('data-level', '0');
    rerender(<WeekStrip days={days} fallbackLevel={2} />);
    expect(squareFor('9월 21일 월요일, 기여 2회, 기록글 없음, 인증됨').style.background).toBe('var(--h2)');
  });

  it('수는 모르고 단계만 아는 날은 "기여 있음" — 하루의 양은 "기여"로 말한다 (QA 3-3)', () => {
    render(<WeekStrip days={[{ ...base, date: '2026-09-21', grassLevel: 2, grassCount: null, verified: true }]} />);
    expect(screen.getByText('9월 21일 월요일, 기여 있음, 기록글 없음, 인증됨')).toBeInTheDocument();
  });

  it('잔디를 모르는 날(hasGrass null)은 "잔디 못 불러옴" 칸 — 채움 없음 · 큰 칸 "—" · 범례는 그 주에 있을 때만 (QA 1-5)', () => {
    const days: StripDay[] = [
      { ...base, date: '2026-11-23', hasGrass: null, grassLevel: null, grassCount: null, verified: null },
      { ...base, date: '2026-11-24', hasGrass: null, grassLevel: null, grassCount: null, hasRecord: true, recordCount: 1, verified: true },
      { ...base, date: '2026-11-25', hasGrass: false, grassLevel: 0, grassCount: 0 },
    ];
    const { rerender } = render(<WeekStrip days={days} />);
    const mon = squareFor('11월 23일 월요일, 잔디 못 불러옴, 기록글 없음, 인증 알 수 없음');
    expect(mon).toHaveClass('unknown');
    expect(mon).not.toHaveAttribute('data-level');
    expect(mon.style.background).toBe('');
    expect(mon).toHaveTextContent('—');
    // 인증 알 수 없음은 꺼진 밑줄
    expect(mon.closest('li')?.querySelector('.ul')).toHaveClass('off');
    expect(squareFor('11월 24일 화요일, 잔디 못 불러옴, 기록글 1개, 인증됨')).toHaveClass('unknown');
    // 기여 없음은 그대로 --h0 채움
    expect(squareFor('11월 25일 수요일, 기여 없음, 기록글 없음, 인증 안 됨')).toHaveAttribute('data-level', '0');
    expect(screen.getByText('잔디 못 불러옴')).toBeInTheDocument();

    rerender(<WeekStrip days={[days[2]!]} />);
    expect(screen.queryByText('잔디 못 불러옴')).toBeNull();

    rerender(<WeekStrip days={days} size={12} />);
    const mini = squareFor('11월 23일 월요일, 잔디 못 불러옴, 기록글 없음, 인증 알 수 없음');
    expect(mini).toHaveClass('unknown');
    expect(mini).not.toHaveTextContent('—');
  });

  it('size 12는 라벨 없는 미니 스트립', () => {
    const { container } = render(<WeekStrip days={WEEK} size={12} />);
    expect(screen.getByRole('list')).toHaveClass('mini');
    expect(container.querySelector('.dl')).toBeNull();
    expect(container.querySelector('.ul')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
  });

  it('legend', () => {
    render(<WeekStrip days={WEEK} legend />);
    expect(screen.getByText('잔디(진할수록 기여 많음)')).toBeInTheDocument();
    expect(screen.getByText('기록글')).toBeInTheDocument();
    expect(screen.getByText('인증일')).toBeInTheDocument();
    expect(screen.getByText('오늘')).toBeInTheDocument();
    expect(screen.getByText('남은 날')).toBeInTheDocument();
  });

  it('범례는 큰 스트립(46 · 54)에 기본으로 달리고, 32 · legend={false}면 빠진다', () => {
    const { unmount } = render(<WeekStrip days={WEEK} size={54} />);
    expect(screen.getByText('인증일')).toBeInTheDocument();
    unmount();
    render(<WeekStrip days={WEEK} size={32} />);
    expect(screen.queryByText('인증일')).toBeNull();
  });

  it("legendFuture={false}면 범례에서 '남은 날'만 빠진다 — 칸의 점선은 그대로 · 기본은 넣는다 (시각규격 16-11 ⑥)", () => {
    const { container, unmount } = render(<WeekStrip days={WEEK} legend legendFuture={false} />);
    expect(screen.queryByText('남은 날')).toBeNull();
    for (const t of ['잔디(진할수록 기여 많음)', '기록글', '인증일', '오늘']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(container.querySelectorAll('.sq.future').length).toBeGreaterThan(0);
    unmount();
    render(<WeekStrip days={WEEK} size={54} />);
    expect(screen.getByText('남은 날')).toBeInTheDocument();
  });

  it('showLabels=false면 요일 라벨을 숨긴다', () => {
    const { container } = render(<WeekStrip days={WEEK} showLabels={false} />);
    expect(container.querySelector('.dl')).toBeNull();
  });
});

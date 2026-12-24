import { screen, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { backend } from '@/test/backend';
import { NO_WARNINGS, PENALTY_WARNINGS, warningHistory, warningItem } from '@/test/fixtures/activity';
import { installHome } from '@/test/fixtures/home';
import { installProfiles } from '@/test/fixtures/profile';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';
import { sentences } from '@/test/sentences';

// bridge + 가짜 백엔드 (warning.graphqls myWarningSummary · warning-history.graphqls myWarningHistory)
beforeEach(() => {
  installHome();
  installProfiles();
});
const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });
/** 박지훈: 경고 3 · 벌칙 대상 */
const asPenalty = () => backend.on('myWarningSummary', PENALTY_WARNINGS).on('myWarningHistory', warningHistory([warningItem('2026-09-21', ['비공개 팀'], 'ACTIVE', 0, 0)]));

// AC-02 내 경고 · 벌칙 (화면설계서 5-1-22 · 목업 W-07)

const E40 = '벌칙을 이행해야 경고가 사라져요. 지금은 차감되지 않아요.';

describe('AC-02 내 경고 · 벌칙', () => {
  it('ACC-AC02-01: 누적 1/3회 · 게이지 1칸 · 벌칙까지 2회 · 연속 통과 1/2주 + 다음 결과 안내 · ④⑤', async () => {
    renderRoute('/warnings');
    const total = await screen.findByRole('region', { name: '누적 경고' });
    expect(total).toHaveTextContent(/1\s*\/\s*3회/);
    expect(within(total).getByText('경고 3회 중 1회')).toBeInTheDocument();
    expect(within(total).getByText('벌칙까지 2회 남았어요.')).toBeInTheDocument();
    const streak = screen.getByRole('region', { name: '연속 통과' });
    expect(streak).toHaveTextContent(/1\s*\/\s*2주/);
    expect(within(streak).getByText('이번 주를 통과하면 경고 1개가 차감되고 연속 횟수는 0으로 돌아가요.')).toBeInTheDocument();

    const rules = screen.getByRole('region', { name: '경고가 쌓이는 기준' });
    expect(within(rules).getAllByRole('term').map((t) => t.textContent)).toEqual(['주간 미달', '2주 연속 통과', '경고 3회', '면제 주간']);
    expect(screen.getByRole('region', { name: '벌칙 대상이 되면' })).toHaveTextContent('경고가 초기화돼요.');
  });

  it('ACC-AC02-03: 경고 이력 — 비공개 팀은 실명 없이 "비공개 팀", 상태 유효 · 차감됨', async () => {
    renderRoute('/warnings');
    const table = await screen.findByRole('table', { name: '경고 이력' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('9/14 ~ 9/20');
    expect(rows[0]).toHaveTextContent('인증일 1일 · 기록글 0개');
    expect(rows[0]).toHaveTextContent('사이드 프로젝트 A팀, 비공개 팀');
    expect(within(rows[0] as HTMLElement).getByText('유효')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('7/13 ~ 7/19');
    expect(rows[1]).toHaveTextContent('웹 프로젝트 B팀');
    expect(within(rows[1] as HTMLElement).getByText('차감됨')).toBeInTheDocument();
    // 본인 팀이어도 비공개 팀 실명은 화면에 없다
    expect(screen.queryByText(/알고리즘 스터디/)).not.toBeInTheDocument();
  });

  // 사용자 결정 2026-12-12 (흐름문구 25-5 W8 · 시각규격 10-7 4항 · 7항 Q2 = A): 이 표의 '—'는 사유 칸이라 칸 이름에 맞춘 문장, 표 → 각주 → 늘 있는 안내
  it("T12 사유가 '—'인 경고가 있으면 표 아래 각주, 늘 있는 안내 앞", async () => {
    const NOTE = "사유가 '—'인 경고는 잔디를 끝내 불러오지 못한 주에 받은 경고예요. 잘못된 결과라면 관리자에게 문의해 주세요.";
    backend.on('myWarningHistory', warningHistory([warningItem('2026-09-14', ['사이드 프로젝트 A팀'], 'ACTIVE', null, null)]));
    renderRoute('/warnings');
    const table = await screen.findByRole('table', { name: '경고 이력' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('—');
    const note = screen.getByText(sentences(NOTE));
    expect(note.nextElementSibling).toHaveTextContent('비공개 팀은 팀 이름 대신 “비공개 팀”으로 보여요.');
  });

  it("T12 사유가 모두 있으면 '—' 각주가 없다", async () => {
    renderRoute('/warnings');
    await screen.findByRole('table', { name: '경고 이력' });
    expect(screen.queryByText(/사유가 '—'인 경고는/)).not.toBeInTheDocument();
  });

  it('ACC-AC02-04: 카테고리가 하나도 남지 않은 경고는 "삭제된 팀"', async () => {
    // 서버가 카테고리를 표시 이름으로 준다 — 남은 팀이 없으면 '삭제된 팀'
    backend.on('myWarningHistory', warningHistory([warningItem('2026-09-14', ['삭제된 팀'], 'ACTIVE')]));
    renderRoute('/warnings');
    const table = await screen.findByRole('table', { name: '경고 이력' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('삭제된 팀');
  });

  it('ACC-AC02-05: 누적 3 — "벌칙 대상" 배지 · ②가 E-40 · "벌칙까지" 문구 없음', async () => {
    asPenalty();
    renderRoute('/warnings', { as: 'penalty' });
    const total = await screen.findByRole('region', { name: '누적 경고' });
    expect(total).toHaveTextContent(/3\s*\/\s*3회/);
    expect(within(total).getByText('벌칙 대상')).toBeInTheDocument();
    expect(within(total).queryByText(/벌칙까지/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '연속 통과' })).getByText(sentences(E40))).toBeInTheDocument();
  });

  it('ACC-AC02-06: 경고 0 · 이력 0 — "받은 경고가 없어요. 잘하고 있어요." · ③ 없음 · ④⑤ 그대로', async () => {
    backend.on('myWarningSummary', NO_WARNINGS).on('myWarningHistory', warningHistory([]));
    renderRoute('/warnings', { as: 'plain' });
    const total = await screen.findByRole('region', { name: '누적 경고' });
    expect(within(total).getByText('받은 경고가 없어요. 잘하고 있어요.')).toBeInTheDocument();
    // 2-4: 0회도 숫자 '0 / 3회' + 게이지(모두 꺼짐) — 홈 · 프로필과 같은 모양
    expect(total).toHaveTextContent(/0\s*\/\s*3회/);
    expect(within(total).getByText('경고 3회 중 0회')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '경고 이력' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '경고가 쌓이는 기준' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '벌칙 대상이 되면' })).toBeInTheDocument();
  });

  it('ACC-AC02-02: ①의 누적 경고와 PR-01 ⑧이 같은 값이다', async () => {
    asPenalty();
    const first = renderRoute('/warnings', { as: 'penalty' });
    expect(await screen.findByRole('region', { name: '누적 경고' })).toHaveTextContent(/3\s*\/\s*3회/);
    first.unmount();
    renderRoute('/profile/me', { as: 'penalty' });
    const warning = await screen.findByRole('region', { name: '경고' });
    expect(warning).toHaveTextContent(/3\s*\/\s*3/);
    expect(within(warning).getByText('벌칙 대상')).toBeInTheDocument();
  });

  it('판정 보류 중(서버 onHold): 숫자 대신 "확인 중" + 안내 · 경고 0 문구 없음', async () => {
    backend.on('myWarningSummary', { onHold: true, holdWeeks: ['2026-09-21'], warningCount: null, streak: null, penaltyTarget: null, penaltyReachedWeek: null }).on('myWarningHistory', { onHold: true, items: [], nextCursor: null });
    renderRoute('/warnings');
    const total = await screen.findByRole('region', { name: '누적 경고' });
    expect(within(total).getByText('확인 중')).toBeInTheDocument();
    expect(within(total).getByText(sentences('판정을 확인하는 중이에요. 확인이 끝나면 경고 수를 보여 드려요.'))).toBeInTheDocument();
    expect(within(total).queryByText('받은 경고가 없어요. 잘하고 있어요.')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '연속 통과' })).not.toHaveTextContent('0/ 2주');
  });
});

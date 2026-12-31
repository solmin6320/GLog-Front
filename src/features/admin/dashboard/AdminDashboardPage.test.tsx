/**
 * AD-01 ②-0 대시보드 · 판정 정정 · 보류 재시도 (화면설계서 5-1-10, 목업 W-15, A5 3-7 ACC-FIX · ACC-ADM-01).
 * 실제 라우터 · Apollo · bridge 전송 + 가짜 백엔드(admin.graphqls)로 띄운다. member(한동관)는 관리자, plain(김철수)은 아니다.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MSG } from '@/domain/messages';
import { backend, backendError } from '@/test/backend';
import { HYUNWOO, installJudgments, judgmentIdOf, judgmentWorld, SEOYUN, type JudgmentWorld } from '@/test/fixtures/admin';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';
import { sentences } from '@/test/sentences';

/* ---------- 도우미 ---------- */

let jw: JudgmentWorld;
beforeEach(() => {
  jw = installJudgments(judgmentWorld());
});
const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });

/** 백엔드로 나간 뮤테이션 (미리보기는 쿼리만 · 뮤테이션 0건 확인용) */
const MUTATIONS = ['correctJudgment', 'retryJudgmentHold', 'retryAllJudgmentHolds'];
const mutations = () => backend.calls().filter((c) => MUTATIONS.includes(c.field)).map((c) => c.field);
const previews = () => backend.calls('previewJudgmentCorrection').length;
const rowFx = (memberId: string, weekStart = '2026-09-21') => {
  const r = jw.weeks.find((w) => w.weekStart === weekStart)?.rows.find((x) => x.member.id === memberId);
  if (!r) throw new Error(`fixture: ${memberId} ${weekStart}`);
  return r;
};

/** 표에서 그 회원의 행 */
function rowOf(name: string): HTMLElement {
  const table = screen.getByRole('table', { name: '판정 결과' });
  const row = within(table)
    .getAllByRole('row')
    .find((r) => within(r).queryByText(name));
  if (!row) throw new Error(`row ${name}`);
  return row;
}

const kpi = (key: string) => {
  const el = document.querySelector<HTMLElement>(`[data-kpi="${key}"]`);
  if (!el) throw new Error(`kpi ${key}`);
  return el;
};

async function openPanelFor(user: ReturnType<typeof renderRoute>['user'], name: string) {
  await user.click(await screen.findByRole('button', { name: `${name} 판정 정정` }));
  return screen.findByRole('complementary', { name: '판정 정정' });
}

/* ---------- 진입 ---------- */

describe('AD-01 대시보드 진입', () => {
  it('ACC-FIX-01 · E-09: 관리자가 아니면 권한 없음 화면이다', async () => {
    renderRoute('/admin', { as: 'plain' });
    expect(await screen.findByText(MSG.forbidden)).toBeInTheDocument();
    expect(screen.queryByText('판정 결과')).not.toBeInTheDocument();
  });

  it('ACC-ADM-01: 요약 카드 3개 고정 = 4 · 2 · 2 (화면정의서 AD-01 ①), 카드는 해당 탭으로 간다', async () => {
    renderRoute('/admin');
    await waitFor(() => expect(kpi('fail')).toHaveTextContent(/지난 주 미달\s*4/));
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(3);
    expect(kpi('penalty')).toHaveTextContent(/벌칙 대상\s*2/);
    expect(kpi('exemption')).toHaveTextContent(/면제 요청 대기\s*2/);
    expect(kpi('penalty')).toHaveAttribute('href', '/admin/warnings');
    expect(kpi('exemption')).toHaveAttribute('href', '/admin/exemptions');
    expect(kpi('fail')).toHaveAttribute('href', '/admin?result=fail');
    // 메뉴 배지는 같은 요약에서 나온다
    expect(screen.getByRole('link', { name: '경고 복구 · 벌칙 2건' })).toBeInTheDocument();
  });

  it('ACC-FIX-02 · M-07: 기본 주차는 가장 최근 판정 주(9/21 ~ 9/27), 집계 · 실행 시각, 팀 열 없음', async () => {
    renderRoute('/admin');
    expect(await screen.findByText('9/28 07:00 실행')).toBeInTheDocument();
    const weekSelect = screen.getByRole('combobox', { name: '주차' });
    expect(weekSelect).toHaveValue('2026-09-21');
    expect(within(weekSelect).getByRole('option', { selected: true })).toHaveTextContent('9/21 ~ 9/27 (지난 주)');
    const counts = screen.getByText('9/28 07:00 실행').parentElement;
    expect(counts).toHaveTextContent(/통과\s*18\s*미달\s*4\s*면제\s*2\s*첫 참가\s*1/);
    const headers = within(screen.getByRole('table', { name: '판정 결과' }))
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['회원', '인증일', '기록글', '결과', '누적 경고', '처리']);
    // 박지훈: 0일 · 0개 · 미달 · 3 + 벌칙 대상 · [정정]
    const row = rowOf('박지훈');
    expect(row).toHaveTextContent(/0일\s*0개\s*미달\s*3\s*벌칙 대상/);
    expect(within(row).getByRole('button', { name: '박지훈 판정 정정' })).toHaveTextContent('정정');
  });

  it('ACC-FIX-15: 결과 필터 · 회원 검색 · 주차를 바꾸면 URL이 바뀌고 다시 조회한다 (새로고침해도 유지)', async () => {
    const { user, router } = renderRoute('/admin');
    await screen.findByText('9/28 07:00 실행');

    await user.selectOptions(screen.getByRole('combobox', { name: '결과' }), 'hold');
    expect(router.state.location.search).toBe('?result=hold');
    await waitFor(() => expect(within(screen.getByRole('table', { name: '판정 결과' })).getAllByRole('row')).toHaveLength(2));
    expect(rowOf('노현우')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: '결과' }), 'all');
    await user.type(screen.getByRole('searchbox', { name: '회원 검색' }), 'jihoon{Enter}');
    expect(router.state.location.search).toBe('?q=jihoon');
    await waitFor(() => expect(within(screen.getByRole('table', { name: '판정 결과' })).getAllByRole('row')).toHaveLength(2));
    expect(rowOf('박지훈')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: '주차' }), '2026-09-14');
    expect(router.state.location.search).toBe('?week=2026-09-14&q=jihoon');
    expect(await screen.findByText('9/21 07:00 실행')).toBeInTheDocument();

    // 가장 최근 판정 주를 다시 고르면 URL에서 week가 빠진다
    await user.selectOptions(screen.getByRole('combobox', { name: '주차' }), '2026-09-21');
    expect(router.state.location.search).toBe('?q=jihoon');
  });

  it('ACC-FIX-15: URL 조건으로 바로 들어오면 툴바가 그 값을 보인다', async () => {
    renderRoute('/admin?week=2026-09-14&q=jihoon&result=fail');
    expect(await screen.findByText('9/21 07:00 실행')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '주차' })).toHaveValue('2026-09-14');
    expect(screen.getByRole('combobox', { name: '결과' })).toHaveValue('fail');
    expect(screen.getByRole('searchbox', { name: '회원 검색' })).toHaveValue('jihoon');
    await waitFor(() => expect(rowOf('박지훈')).toHaveTextContent('미달'));
  });

  it('5-4-9: 판정 전인 이번 주를 고르면 실행 안내가 나온다', async () => {
    renderRoute('/admin?week=2026-09-28');
    expect(await screen.findByText('이번 주 판정은 다음 월요일 오전에 실행돼요.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '판정 결과' })).not.toBeInTheDocument();
  });
});

/* ---------- 정정 ---------- */

describe('AD-01 ⑩ 판정 정정', () => {
  it('ACC-FIX-03 · 04 · 06 · 08 · 09: 박지훈 미달 → 통과 — 미리보기는 쿼리만, 확인 후 정정하고 요약 · 배지가 다시 계산된다', async () => {
    const { user, router } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    expect(router.state.location.search).toBe(`?fix=${judgmentIdOf('6')}`);

    // 대상 · 주차 · 인증일 · 기록글 + 행은 '정정 중'(텍스트)
    expect(within(p).getByText('박지훈')).toBeInTheDocument();
    expect(within(p).getByText('9/21 ~ 9/27 · 인증일 0일, 기록글 0개')).toBeInTheDocument();
    expect(within(rowOf('박지훈')).getByText('정정 중')).toBeInTheDocument();
    // 라디오: 미달 · 지금 결과 / 통과로 정정 / 면제로 정정
    const radios = within(p).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-labelledby') && document.getElementById(r.getAttribute('aria-labelledby') ?? '')?.textContent)).toEqual([
      '미달',
      '통과로 정정',
      '면제로 정정',
    ]);
    expect(within(p).getByRole('radio', { name: '미달' })).toBeChecked();
    expect(within(p).getByRole('radio', { name: '미달' })).toHaveAccessibleDescription('지금 결과');
    const submit = within(p).getByRole('button', { name: '정정하고 재계산' });
    expect(submit).toBeDisabled();

    await user.click(within(p).getByRole('radio', { name: '통과로 정정' }));
    expect(await within(p).findByText('3회 → 2회')).toBeInTheDocument();
    expect(within(p).getByText('해제')).toBeInTheDocument();
    expect(within(p).getByText('1주')).toBeInTheDocument();
    expect(within(p).getByText(sentences('아직 아무것도 바뀌지 않았어요. 아래 버튼을 눌러야 반영돼요.'))).toBeInTheDocument();
    expect(within(p).getByText('이 회원은 벌칙 대상에서 빠져요.')).toBeInTheDocument();
    // ACC-FIX-06: 사유가 비면 비활성
    expect(submit).toBeDisabled();
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), '   ');
    expect(submit).toBeDisabled();
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), 'GitHub 비공개 기여 설정이 꺼져 있었던 것을 확인했어요');
    expect(submit).toBeEnabled();
    expect(previews()).toBeGreaterThan(0);
    expect(mutations()).toEqual([]);

    await user.click(submit);
    const dialog = await screen.findByRole('dialog', { name: '판정을 정정할까요?' });
    expect(within(dialog).getByText('경고가 3개에서 2개로 바뀌어요.')).toBeInTheDocument();
    expect(within(dialog).getByText('이 회원은 벌칙 대상에서 빠져요.')).toBeInTheDocument();
    expect(mutations()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: '정정하기' }));

    expect(await screen.findByText('정정했어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('complementary', { name: '판정 정정' })).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
    expect(mutations()).toEqual(['correctJudgment']);
    // 판정 목록 · 요약 카드 · 메뉴 배지가 다시 계산된 값
    await waitFor(() => expect(kpi('penalty')).toHaveTextContent(/벌칙 대상\s*1/));
    expect(kpi('fail')).toHaveTextContent(/지난 주 미달\s*3/);
    expect(screen.getByRole('link', { name: '경고 복구 · 벌칙 1건' })).toBeInTheDocument();
    const row = rowOf('박지훈');
    expect(row).toHaveTextContent(/통과\s*정정됨\s*2/);
    expect(within(row).queryByText('벌칙 대상')).not.toBeInTheDocument();
    // 미리보기 때 본 현재 결과(FAIL)를 expectedStatus로 보낸다 (expectedBasis → expectedStatus)
    expect(backend.calls('correctJudgment')[0]?.args.input).toMatchObject({ judgmentId: judgmentIdOf('6'), status: 'PASS', expectedStatus: 'FAIL' });
  });

  it('ACC-FIX-10: [취소]하면 패널이 닫히고 뮤테이션은 0건이다', async () => {
    const { user, router } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    await user.click(within(p).getByRole('radio', { name: '면제로 정정' }));
    expect(await within(p).findByText('3회 → 2회')).toBeInTheDocument();
    await user.click(within(p).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('complementary', { name: '판정 정정' })).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
    expect(mutations()).toEqual([]);
    expect(screen.getByRole('button', { name: '박지훈 판정 정정' })).toHaveFocus();
  });

  it('ACC-FIX-11: 미리보기 뒤 다른 변경이 먼저 반영되면 반영하지 않고 미리보기를 다시 받아 알린다', async () => {
    const { user } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    await user.click(within(p).getByRole('radio', { name: '통과로 정정' }));
    await within(p).findByText('3회 → 2회');
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), '사유');
    const before = previews();

    jw.changeBehindBack = true; // 다른 관리자가 먼저 바꿨다 → 서버가 JUDGMENT_CHANGED
    await user.click(within(p).getByRole('button', { name: '정정하고 재계산' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '정정하기' }));

    expect(await within(p).findByText(MSG.previewStale)).toBeInTheDocument();
    expect(rowFx('6').status).toBe('FAIL');
    await waitFor(() => expect(previews()).toBe(before + 1));
    expect(screen.queryByText('정정했어요.')).not.toBeInTheDocument();

    // 새 미리보기로 다시 반영하면 된다
    const submit = within(p).getByRole('button', { name: '정정하고 재계산' });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '정정하기' }));
    expect(await screen.findByText('정정했어요.')).toBeInTheDocument();
    expect(mutations()).toEqual(['correctJudgment', 'correctJudgment']);
  });

  it('흐름문구 21 T14: 정정 사유에 보이지 않는 글자만 넣으면 [정정하고 재계산]이 꺼져 있다 · 보낼 때는 앞뒤를 지운다', async () => {
    const { user } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    await user.click(within(p).getByRole('radio', { name: '통과로 정정' }));
    const submit = within(p).getByRole('button', { name: '정정하고 재계산' });
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), '\u200B\u00AD\u00A0');
    expect(submit).toBeDisabled();
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), '확인했어요\u200B');
    expect(submit).toBeEnabled();
    await user.click(submit);
    const dialog = await screen.findByRole('dialog', { name: '판정을 정정할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '정정하기' }));
    await waitFor(() => expect(backend.calls('correctJudgment')).toHaveLength(1));
    expect(backend.calls('correctJudgment')[0]?.args).toMatchObject({ input: { reason: '확인했어요' } });
  });

  // 제외 판정은 면제로만 정정한다 (화면설계서 ②-0 · EX-AD01-03, 흐름문구 40-7 — 서버도 그 밖은 JUDGMENT_NOT_CORRECTABLE)
  it.each([
    ['FIRST_WEEK', '첫 참가'],
    ['SUSPENDED', '이용 정지'],
  ])('ACC-FIX-16: 제외(%s) 행은 면제로만 정정한다 (다음 페이지 행도 ?fix=로 바로 연다)', async (skipReason, label) => {
    Object.assign(rowFx('5'), { skipReason });
    renderRoute(`/admin?fix=${judgmentIdOf('5')}`);
    const p = await screen.findByRole('complementary', { name: '판정 정정' });
    expect(await within(p).findByText('서연')).toBeInTheDocument();
    expect(within(p).getByRole('radio', { name: new RegExp(`^${label}`) })).toBeChecked();
    expect(within(p).getByRole('radio', { name: '면제로 정정' })).toBeInTheDocument();
    expect(within(p).getAllByRole('radio')).toHaveLength(2);
    expect(within(p).queryByText(/제외/)).not.toBeInTheDocument();
  });

  it('ACC-FIX-07: 이행 체크 이전 주차를 정정하면 미리보기가 고정점을 알린다 (E-58)', async () => {
    // 벌칙 이행(9/30) 이전 주라 서버는 기록만 바꾸고 경고 수는 비교하지 않는다(recordOnly)
    jw.impacts[`${judgmentIdOf('6')}:PASS`] = { onHold: false, warningCountBefore: 0, warningCountAfter: 0, entersPenalty: false, leavesPenalty: false, recordOnly: true, affectedWeeks: 0 };
    const { user } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    await user.click(within(p).getByRole('radio', { name: '통과로 정정' }));
    expect(await within(p).findByText('이미 벌칙을 이행한 주간이에요. 기록만 고치고 경고 수는 그대로 둬요.')).toBeInTheDocument();
    expect(within(p).getByText('0회 → 0회')).toBeInTheDocument();
  });
});

/* ---------- 보류 ---------- */

describe('AD-01 ⑦⑧⑨ 보류', () => {
  /** 시드 보류(노현우 API_ERROR)에 백서윤을 아이디 변경 보류로 더한다 */
  function addIdentityHold() {
    Object.assign(rowFx(SEOYUN.id), { status: 'HOLD', holdReason: 'IDENTITY_MISMATCH', verifiedDays: null, recordCount: null, warningCount: null });
  }

  it('ACC-FIX-12: 보류 2명 — 집계 옆 배지, 안내 문구, 행은 [재시도] 또는 재로그인 필요', async () => {
    addIdentityHold();
    renderRoute('/admin');
    const executed = await screen.findByText('9/28 07:00 실행');
    expect(executed.parentElement).toHaveTextContent('보류 2');
    expect(await screen.findByText('보류 2명')).toBeInTheDocument();
    expect(screen.getByText('보류 2명').closest('p')).toHaveTextContent('보류 2명 · GitHub 응답 실패로 아직 판정하지 못했어요.');
    const heldList = screen.getByRole('list', { name: '보류 회원' });
    expect(within(heldList).getByText('본인이 다시 로그인해야 풀려요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '전체 재시도' })).toBeInTheDocument();
    // 보류 행: [정정]이 아니라 [재시도] / 아이디 변경은 재시도 대신 안내
    expect(within(rowOf('노현우')).getByRole('button', { name: '노현우 재시도' })).toBeInTheDocument();
    expect(within(rowOf('노현우')).queryByRole('button', { name: /정정/ })).not.toBeInTheDocument();
    // 보류 주 행은 결과 · 누적 경고 둘 다 '보류'(warn) — 둘 다 참이라 그대로 둔다 (흐름문구 20-4, 시각규격 10-5 V3)
    expect(within(rowOf('노현우')).getAllByText('보류').map((b) => b.getAttribute('data-tone'))).toEqual(['warn', 'warn']);
    expect(within(rowOf('백서윤')).getByText('재로그인 필요')).toBeInTheDocument();
    expect(within(rowOf('백서윤')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('ACC-FIX-14: [전체 재시도] → 확인 → 보류 건만 다시 돌고 "{n}명 처리했어요."', async () => {
    addIdentityHold();
    const { user } = renderRoute('/admin');
    await user.click(await screen.findByRole('button', { name: '전체 재시도' }));
    // 확인창은 서버가 실제로 다시 돌리는 보류 전체(아이디 변경 포함)를 센다 (흐름문구 22-3 O-1)
    const dialog = await screen.findByRole('dialog', { name: '보류 2명을 다시 판정할까요?' });
    expect(mutations()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: '전체 재시도' }));
    // R9 (1, 1): 처리한 사람이 있으니 success, 남은 수는 글자가 말한다 (흐름문구 20-6, 시각규격 10-5 5항)
    const toast = await screen.findByText('1명 처리했어요. 1명은 아직 보류예요.');
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'success');
    expect(mutations()).toEqual(['retryAllJudgmentHolds']);
    // 남은 보류는 아이디 변경 1명뿐 → 문구가 바뀌고 [전체 재시도]가 없다
    await waitFor(() => expect(screen.getByText('보류 1명').closest('p')).toHaveTextContent('보류 1명 · 본인이 다시 로그인해야 풀려요.'));
    expect(screen.queryByRole('button', { name: '전체 재시도' })).not.toBeInTheDocument();
    expect(within(rowOf('노현우')).queryByText('보류')).not.toBeInTheDocument();
    expect(rowFx(HYUNWOO.id).status).not.toBe('HOLD');
    expect(rowFx(SEOYUN.id).status).toBe('HOLD');
  });

  it('ACC-FIX-12: 행 [재시도]는 확인 없이 그 사람만 다시 판정한다', async () => {
    const { user } = renderRoute('/admin');
    await user.click(await screen.findByRole('button', { name: '노현우 재시도' }));
    expect((await screen.findByText('1명 처리했어요.')).closest('[data-tone]')).toHaveAttribute('data-tone', 'success');
    await waitFor(() => expect(screen.queryByText('보류 1명')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('9/28 07:00 실행').parentElement).not.toHaveTextContent('보류');
  });

  it('ACC-FIX-13: 보류 0명이면 배지 · 안내 · [전체 재시도]가 없고 빈 상태 문구도 없다', async () => {
    Object.assign(rowFx(HYUNWOO.id), { status: 'PASS', holdReason: null, verifiedDays: 3, recordCount: 1, warningCount: 0 });
    renderRoute('/admin');
    const executed = await screen.findByText('9/28 07:00 실행');
    await waitFor(() => expect(kpi('penalty')).toHaveTextContent('2'));
    expect(executed.parentElement).not.toHaveTextContent('보류');
    expect(screen.queryByRole('list', { name: '보류 회원' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전체 재시도' })).not.toBeInTheDocument();
    expect(screen.queryByText(/보류 \d명/)).not.toBeInTheDocument();
  });
});

/* ---------- 보류 표시 · 재시도 결과 (흐름문구 20절 F-R3 · F-R6 · 20-4-2) ---------- */

describe('F-R3 누적 경고 보류 · F-R6 재시도 토스트 · 20-4-2 미리보기 보류', () => {
  const FOOT = '누적 경고 ‘보류’는 보류된 주가 풀린 뒤에 계산돼요.';
  const toastOf = async (text: string) => (await screen.findByText(text)).closest('[data-tone]');

  it('R8: 경고 null(보류 주가 남은 회원)의 다른 주 행 — 결과는 그 주 결과, 누적 경고는 "보류" 배지 하나, 벌칙 대상 없음, 표 아래 각주', async () => {
    // 박지훈은 경고 3(벌칙 대상)이지만 보류가 남아 서버가 null을 준다
    rowFx('6').warningCount = null;
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    const row = rowOf('박지훈');
    expect(within(row).getByText('미달')).toBeInTheDocument();
    expect(within(row).getByText('보류')).toHaveAttribute('data-tone', 'warn');
    expect(within(row).queryByText('벌칙 대상')).not.toBeInTheDocument();
    expect(within(row).queryByText('0')).not.toBeInTheDocument();
    // 표 아래 각주 한 줄 — 표(와 LoadMore) 뒤에 온다 (시각규격 10-5 4항)
    const foot = screen.getByText(FOOT);
    expect(screen.getAllByText(FOOT)).toHaveLength(1);
    expect(screen.getByRole('table', { name: '판정 결과' }).compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 숫자 행은 그대로
    expect(within(rowOf('정하늘')).getByText('벌칙 대상')).toBeInTheDocument();
  });

  it('R8: 경고 null 행이 없으면 각주가 없다', async () => {
    Object.assign(rowFx(HYUNWOO.id), { status: 'PASS', holdReason: null, verifiedDays: 3, recordCount: 1, warningCount: 0 });
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    expect(screen.queryByText(FOOT)).not.toBeInTheDocument();
  });

  it('R9 · R10 행 (0, 1): GitHub가 아직이면 "아직 보류예요. 보류 목록에서 사유를 확인해 주세요." (info)', async () => {
    jw.githubDown = true;
    const { user } = renderRoute('/admin');
    await user.click(await screen.findByRole('button', { name: '노현우 재시도' }));
    expect(await toastOf('아직 보류예요. 보류 목록에서 사유를 확인해 주세요.')).toHaveAttribute('data-tone', 'info');
    expect(screen.queryByText('다시 판정할 수 있는 보류가 없어요.')).not.toBeInTheDocument();
    expect(rowFx(HYUNWOO.id).status).toBe('HOLD');
  });

  it('R9 · R10 전체 (0, 2): 남은 것만 있으면 "{h}명은 아직 보류예요. …" (info), "보류가 없어요"가 아니다 (F-R6)', async () => {
    jw.githubDown = true;
    Object.assign(rowFx(SEOYUN.id), { status: 'HOLD', holdReason: 'IDENTITY_MISMATCH', verifiedDays: null, recordCount: null, warningCount: null });
    const { user } = renderRoute('/admin');
    await user.click(await screen.findByRole('button', { name: '전체 재시도' }));
    // 확인창 숫자 = 보류 전체(API 오류 1 · 재로그인 1) = 결과 토스트의 남은 수 (흐름문구 22-3 O-1, 화면정의서 AD-01 ⑥)
    const dialog = await screen.findByRole('dialog', { name: '보류 2명을 다시 판정할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '전체 재시도' }));
    expect(await toastOf('2명은 아직 보류예요. 보류 목록에서 사유를 확인해 주세요.')).toHaveAttribute('data-tone', 'info');
    expect(screen.queryByText('다시 판정할 수 있는 보류가 없어요.')).not.toBeInTheDocument();
  });

  it('R9 전체 (0, 0): 그 사이 다 풀려 대상이 정말 없을 때만 "다시 판정할 수 있는 보류가 없어요." (info)', async () => {
    const { user } = renderRoute('/admin');
    await user.click(await screen.findByRole('button', { name: '전체 재시도' }));
    const dialog = await screen.findByRole('dialog');
    // 확인창이 떠 있는 동안 자동 재시도로 풀렸다
    Object.assign(rowFx(HYUNWOO.id), { status: 'PASS', holdReason: null, verifiedDays: 3, recordCount: 1, warningCount: 0 });
    await user.click(within(dialog).getByRole('button', { name: '전체 재시도' }));
    expect(await toastOf('다시 판정할 수 있는 보류가 없어요.')).toHaveAttribute('data-tone', 'info');
  });

  it('R12: 정정 미리보기가 보류(onHold)면 경고 줄 · 확인창이 "보류 중인 주가 있어 경고 수를 비교하지 않아요.", "0회 → 0회" 없음', async () => {
    jw.impacts[`${judgmentIdOf('6')}:PASS`] = { onHold: true, warningCountBefore: null, warningCountAfter: null, entersPenalty: false, leavesPenalty: false, recordOnly: false, affectedWeeks: 1 };
    const { user } = renderRoute('/admin');
    const p = await openPanelFor(user, '박지훈');
    await user.click(within(p).getByRole('radio', { name: '통과로 정정' }));
    expect(await within(p).findByText('보류 중인 주가 있어 경고 수를 비교하지 않아요.')).toBeInTheDocument();
    expect(within(p).queryByText(/회 → /)).not.toBeInTheDocument();
    // 벌칙 대상 줄 · 다시 계산되는 주차 줄은 서버 값 그대로
    expect(within(p).getByText('변화 없음')).toBeInTheDocument();
    expect(within(p).getByText('1주')).toBeInTheDocument();
    await user.type(within(p).getByRole('textbox', { name: /사유/ }), '확인했어요');
    await user.click(within(p).getByRole('button', { name: '정정하고 재계산' }));
    const dialog = await screen.findByRole('dialog', { name: '판정을 정정할까요?' });
    expect(within(dialog).getByText('보류 중인 주가 있어 경고 수를 비교하지 않아요.')).toBeInTheDocument();
    expect(within(dialog).queryByText(/개에서|그대로예요/)).not.toBeInTheDocument();
  });
});

/* ---------- 백엔드 #110 (흐름문구 25절) ---------- */

describe('AD-01 ⑧ 전체 팀 (Q-18, 흐름문구 25-2 ① ②)', () => {
  const team = (i: number, o: Record<string, unknown> = {}) => ({
    id: String(100 + i),
    name: `팀${i}`,
    // 판정 표 가짜 데이터(회원 1~30)와 겹치지 않는 id — 같은 Member 캐시에 다른 닉네임이 섞이지 않게
    leader: { id: '77', nickname: '문지아', githubLogin: 'jia-moon', profileImageUrl: null },
    memberCount: 3,
    isPublic: true,
    createdAt: '2026-09-01T10:00:00+09:00',
    ...o,
  });
  const teamsTable = () => screen.findByRole('table', { name: '전체 팀' });
  const bodyRows = async () => within(await teamsTable()).getAllByRole('row').slice(1);

  it('T1 · T3 대시보드 맨 아래 "전체 팀": 팀 이름(→ 현황판) · 공개 배지 · 팀장(→ 프로필) · n명 · YYYY.MM.DD · [팀 관리](→ 팀 관리). 비공개 팀도 실제 이름', async () => {
    backend.on('adminTeams', {
      items: [
        team(1, { id: '6', name: '클라우드 인프라 스터디', isPublic: false, memberCount: 1, createdAt: '2025-12-31T23:30:00+09:00' }),
        team(2, { id: '1', name: '사이드 프로젝트 A팀', leader: { id: '1', nickname: '한동관', githubLogin: 'handong-gwan', profileImageUrl: null }, memberCount: 4 }),
      ],
      nextCursor: null,
    });
    renderRoute('/admin');
    const heading = await screen.findByRole('heading', { level: 2, name: '전체 팀' });
    // 맨 아래 섹션
    expect(screen.getAllByRole('heading', { level: 2 }).at(-1)).toBe(heading);
    expect(within(await teamsTable()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['팀', '팀장', '팀원', '만든 날', '처리']);

    const [first, second] = await bodyRows();
    const cells = within(first!).getAllByRole('cell');
    expect(within(cells[0]!).getByRole('link', { name: '클라우드 인프라 스터디' })).toHaveAttribute('href', '/teams/6');
    expect(cells[0]).toHaveTextContent('비공개');
    expect(within(cells[1]!).getByRole('link', { name: '문지아' })).toHaveAttribute('href', '/profile/77');
    expect(cells[2]).toHaveTextContent('1명');
    // 연도까지 (KST)
    expect(cells[3]).toHaveTextContent('2025.12.31');
    expect(within(first!).getByRole('link', { name: '팀 관리: 클라우드 인프라 스터디' })).toHaveAttribute('href', '/teams/6/manage');
    expect(within(second!).getAllByRole('cell')[0]).toHaveTextContent('공개');
    expect(within(second!).getAllByRole('cell')[2]).toHaveTextContent('4명');
    expect(within(second!).getByRole('link', { name: '팀 관리: 사이드 프로젝트 A팀' })).toBeInTheDocument();
  });

  // 끝 문장: 판정 표 · 공지 관리와 같이 두 쪽 이상 본 뒤 끝이면 '여기까지예요.' (PM 결정 2026-12-12, 시각규격 10-7 7항 Q1 = A — 25-2 ② '쓰지 않는다'보다 화면 사이 동일성)
  it('T2 20개를 넘으면 [더 보기], 마지막 쪽에서 버튼이 사라지고 "여기까지예요."', async () => {
    backend.on('adminTeams', ({ after }) =>
      after ? { items: [team(21)], nextCursor: null } : { items: Array.from({ length: 20 }, (_, i) => team(i + 1)), nextCursor: 'c20' },
    );
    const { user } = renderRoute('/admin');
    expect(await bodyRows()).toHaveLength(20);
    const section = screen.getByRole('heading', { name: '전체 팀' }).closest('section') as HTMLElement;
    await user.click(within(section).getByRole('button', { name: '더 보기' }));
    await waitFor(async () => expect(await bodyRows()).toHaveLength(21));
    expect(backend.calls('adminTeams').at(-1)?.args).toEqual({ after: 'c20' });
    expect(within(section).queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    expect(within(section).getByText('여기까지예요.')).toBeInTheDocument();
  });

  it('T2 한 쪽뿐이면 [더 보기] · 끝 문장이 없다', async () => {
    backend.on('adminTeams', { items: [team(1)], nextCursor: null });
    renderRoute('/admin');
    expect(await bodyRows()).toHaveLength(1);
    const section = screen.getByRole('heading', { name: '전체 팀' }).closest('section') as HTMLElement;
    expect(within(section).queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    expect(within(section).queryByText('여기까지예요.')).not.toBeInTheDocument();
  });

  it('오류면 섹션 안 빨간 안내 "전체 팀을 불러오지 못했어요." + [다시 시도] (① 처리 대기 요약과 같은 모양)', async () => {
    let fail = true;
    backend.on('adminTeams', () => {
      if (fail) throw backendError('INTERNAL_ERROR');
      return { items: [team(1)], nextCursor: null };
    });
    const { user } = renderRoute('/admin');
    const section = (await screen.findByRole('heading', { name: '전체 팀' })).closest('section') as HTMLElement;
    expect(await within(section).findByText('전체 팀을 불러오지 못했어요.')).toBeInTheDocument();
    // 판정 표는 그대로 보인다 — 화면 전체 예외가 아니다
    expect(screen.getByRole('table', { name: '판정 결과' })).toBeInTheDocument();
    fail = false;
    await user.click(within(section).getByRole('button', { name: '다시 시도' }));
    expect(await bodyRows()).toHaveLength(1);
  });

  it('T2 0개면 "아직 만든 팀이 없어요."', async () => {
    renderRoute('/admin');
    const section = (await screen.findByRole('heading', { name: '전체 팀' })).closest('section') as HTMLElement;
    expect(await within(section).findByText('아직 만든 팀이 없어요.')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });
});

describe("AD-01 ④ 인증일 '—' 미달 각주 (흐름문구 25-5 W9)", () => {
  const W9 = "인증일이 '—'인 미달은 본인 재로그인을 기다리다 기한이 지난 주예요. 필요하면 [정정]으로 바꿀 수 있어요.";

  it('T12 정정 없는 미달 · 인증일 null 행이 있으면 표 아래 W9', async () => {
    Object.assign(rowFx('3'), { verifiedDays: null, recordCount: null });
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    expect(await screen.findByText(W9)).toBeInTheDocument();
    expect(within(rowOf('이민수')).getAllByRole('cell')[1]).toHaveTextContent('—');
  });

  it('T12 그런 행이 없으면 붙지 않는다', async () => {
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    expect(screen.queryByText(W9)).not.toBeInTheDocument();
  });

  it('T12 정정된 미달 행만 인증일이 null이면 붙지 않는다', async () => {
    Object.assign(rowFx('3'), { verifiedDays: null, recordCount: null, corrected: true });
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    await screen.findByText('정정됨');
    expect(screen.queryByText(W9)).not.toBeInTheDocument();
  });

  it('M14 EXCLUDED + SUSPENDED → 관리자 표 "이용 정지", 첫 참가 집계에는 더하지 않는다 (흐름문구 40-7)', async () => {
    Object.assign(rowFx('8'), { status: 'EXCLUDED', skipReason: 'SUSPENDED' });
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    expect(within(rowOf('최수진')).getByText('이용 정지')).toBeInTheDocument();
    expect(screen.getByText('9/28 07:00 실행').parentElement).toHaveTextContent(/면제\s*1\s*첫 참가\s*1/);
  });

  it('T11 EXEMPT + LOOKUP_EXPIRED → 관리자 표에서도 "면제"', async () => {
    Object.assign(rowFx('8'), { skipReason: 'LOOKUP_EXPIRED' });
    renderRoute('/admin');
    await screen.findByRole('table', { name: '판정 결과' });
    expect(within(rowOf('최수진')).getByText('면제')).toBeInTheDocument();
  });
});

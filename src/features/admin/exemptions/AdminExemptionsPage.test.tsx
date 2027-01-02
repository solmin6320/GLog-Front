/**
 * AD-01 ②-3 면제 관리 탭 (화면설계서 5-1-10 ②-3, A5 ACC-ADM-04 ~ 11 · E-44 · E-45 · E-48).
 * 실제 라우터 · Apollo · bridge 전송 + 가짜 백엔드(exemption.graphqls)로 띄운다. member(한동관)는 관리자다. 시각은 2026-10-01(목) — 이번 주 9/28.
 * 시드: 면제 기간 9/7(지난 주) · 10/19 · 10/26, 대기 요청 2건(한지우 → 조성민 9/28 · 한동관 → 김철수 10/5).
 */
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { MSG } from '@/domain/messages';
import { isMonday } from '@/shared/lib/kst';
import { backend, backendError } from '@/test/backend';
import { adminBaseline, exemptionWorld, installExemptions, type ExemptionWorld } from '@/test/fixtures/admin';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';

/* ---------- 도우미 ---------- */

let ew: ExemptionWorld;
beforeEach(() => {
  adminBaseline();
  ew = installExemptions(exemptionWorld());
});
const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });

/** 백엔드로 나간 뮤테이션 (미리보기는 쿼리만인지 확인) */
const MUTATIONS = ['createExemptionPeriod', 'updateExemptionPeriod', 'deleteExemptionPeriod', 'approvePersonalExemption', 'rejectPersonalExemption'];
const mutationsSent = () => backend.calls().filter((c) => MUTATIONS.includes(c.field)).map((c) => c.field);
const requestFx = (id: string) => {
  const r = ew.requests.find((x) => x.id === id);
  if (!r) throw new Error(`fixture: request ${id}`);
  return r;
};

type TableName = '전체 면제 기간' | '개인 면제 요청';
const table = (name: TableName) => screen.getByRole('table', { name });

function rowIn(name: TableName, text: string): HTMLElement {
  const row = within(table(name))
    .getAllByRole('row')
    .find((r) => within(r).queryByText(text));
  if (!row) throw new Error(`row ${text}`);
  return row;
}

async function ready() {
  await screen.findByRole('table', { name: '전체 면제 기간' });
  await screen.findByRole('table', { name: '개인 면제 요청' });
}

/** [면제 기간 등록] → 주 · 사유를 채워 [등록]까지 */
async function openRegister(user: ReturnType<typeof renderRoute>['user'], weekStart: string, reason: string) {
  await user.click(screen.getByRole('button', { name: '면제 기간 등록' }));
  const dialog = await screen.findByRole('dialog', { name: '면제 기간 등록' });
  await user.selectOptions(within(dialog).getByRole('combobox', { name: '주간' }), weekStart);
  if (reason) await user.type(within(dialog).getByRole('textbox', { name: '사유' }), reason);
  await user.click(within(dialog).getByRole('button', { name: '등록' }));
  return dialog;
}

/* ---------- 진입 ---------- */

describe('AD-01 ②-3 진입', () => {
  it('E-09: 관리자가 아니면 권한 없음 화면이다', async () => {
    renderRoute('/admin/exemptions', { as: 'plain' });
    expect(await screen.findByText(MSG.forbidden)).toBeInTheDocument();
    expect(screen.queryByText('전체 면제 기간')).not.toBeInTheDocument();
  });

  it('⑤ 면제 기간: 최근 주부터 · 지난 주간 표시 · "모든 회원에게 적용" 안내', async () => {
    renderRoute('/admin/exemptions');
    await ready();
    expect(screen.getByRole('heading', { level: 2, name: '면제 관리' })).toBeInTheDocument();
    expect(screen.getByText('대기 중인 요청 2건')).toBeInTheDocument();
    expect(screen.getByText('모든 회원에게 적용 · 주 단위')).toBeInTheDocument();

    const rows = within(table('전체 면제 기간')).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^10\/26 ~ 11\/1\s*중간고사 기간 \(2주차\)/),
      expect.stringMatching(/^10\/19 ~ 10\/25\s*중간고사 기간/),
      expect.stringMatching(/^9\/7 ~ 9\/13\s*지난 주간\s*2학기 개강 주간/),
    ]);
  });

  it('ACC-ADM-07: 요청 행은 "{요청 팀장} → {대상 회원} · {주차}" + 사유. 팀 이름은 없다', async () => {
    renderRoute('/admin/exemptions');
    await ready();
    const requests = table('개인 면제 요청');
    expect(within(requests).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['요청', '주간', '사유', '처리']);
    expect(rowIn('개인 면제 요청', '한지우 → 조성민')).toHaveTextContent(/한지우 → 조성민\s*9\/28 ~ 10\/4\s*예비군 훈련이 있어요\./);
    expect(rowIn('개인 면제 요청', '한동관 → 김철수')).toHaveTextContent(/10\/5 ~ 10\/11\s*학회 발표 준비로 한 주 쉬어요\./);

    for (const name of ['사이드 프로젝트 A팀', '알고리즘 스터디', '웹 프로젝트 B팀']) expect(requests).not.toHaveTextContent(name);
    expect(screen.getByText('승인하면 그 회원이 속한 모든 팀에서 그 주 판정이 빠져요. 요청한 팀 이름은 표시하지 않아요.')).toBeInTheDocument();
  });
});

/* ---------- ⑥ 등록 ---------- */

describe('AD-01 ②-3 ⑥ 면제 기간 등록', () => {
  it('ACC-ADM-04: 판정 전 주 → 바로 등록되고 목록에 M/D ~ M/D + 사유 행이 생긴다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await openRegister(user, '2026-10-05', '축제 주간');

    expect(await screen.findByText('등록했어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(rowIn('전체 면제 기간', '축제 주간')).toHaveTextContent(/10\/5 ~ 10\/11\s*축제 주간/);
    expect(mutationsSent()).toEqual(['createExemptionPeriod']);
    expect(backend.calls('createExemptionPeriod')[0]?.args).toEqual({ input: { weekStart: '2026-10-05', reason: '축제 주간' } });
  });

  it('ACC-ADM-04: 주는 월 ~ 일 단위로만 고를 수 있다 · 기본은 이번 주', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(screen.getByRole('button', { name: '면제 기간 등록' }));
    const select = within(await screen.findByRole('dialog', { name: '면제 기간 등록' })).getByRole('combobox', { name: '주간' });
    const values = within(select)
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value);
    expect(values.length).toBeGreaterThan(10);
    expect(values.every(isMonday)).toBe(true);
    expect(select).toHaveValue('2026-09-28');
    expect(within(select).getByRole('option', { name: '9/28 ~ 10/4 (이번 주)' })).toBeInTheDocument();
  });

  it('사유를 비우면 막히고 커서가 사유 칸으로 간다 · 뮤테이션은 0건이다 (화면정의서 3-3)', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openRegister(user, '2026-10-05', '');
    expect(await within(dialog).findByText('사유를 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '사유' })).toHaveFocus();
    expect(mutationsSent()).toEqual([]);
  });

  it('흐름문구 21 T14: 보이지 않는 글자만 넣은 사유는 빈 칸 — "사유를 입력해 주세요." · 뮤테이션 0건', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openRegister(user, '2026-10-05', '\u200B\u00AD');
    expect(await within(dialog).findByText('사유를 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '사유' })).toHaveFocus();
    expect(mutationsSent()).toEqual([]);
  });

  it('이미 면제 기간인 주는 그 자리에서 막힌다', async () => {
    // 서버 미리보기는 중복을 알려 주지 않는다 → 등록을 보내고 서버의 EXEMPTION_PERIOD_DUPLICATE(bridge가 EXEMPTION_DUPLICATE로)를 그 자리에 보인다
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openRegister(user, '2026-10-19', '중복');
    expect(await within(dialog).findByText('이미 면제 기간으로 등록된 주간이에요.')).toBeInTheDocument();
    expect(ew.periods.filter((p) => p.weekStart === '2026-10-19')).toHaveLength(1);
  });

  it('ACC-ADM-05: 판정이 끝난 주 → 영향 미리보기형이 먼저 뜬다. [이전] · [취소]면 뮤테이션 0건', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openRegister(user, '2026-09-21', '태풍 휴교');

    const preview = await within(dialog).findByRole('region', { name: '재계산 미리보기' });
    expect(preview).toHaveTextContent('판정이 끝난 주간이에요. 그 주 이후 모든 주차의 연속 통과와 경고 차감이 다시 계산돼요.');
    expect(preview).toHaveTextContent(/판정이 바뀌는 회원 \d+명/);
    expect(within(dialog).getByText('9/21 ~ 9/27 · 태풍 휴교')).toBeInTheDocument();
    expect(mutationsSent()).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: '이전' }));
    expect(within(dialog).getByRole('combobox', { name: '주간' })).toHaveValue('2026-09-21');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mutationsSent()).toEqual([]);
  });

  it('ACC-ADM-05: 미리보기에서 [등록] → 반영되고 그 주 판정이 면제로 바뀐다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openRegister(user, '2026-09-21', '태풍 휴교');
    await within(dialog).findByRole('region', { name: '재계산 미리보기' });
    await user.click(within(dialog).getByRole('button', { name: '등록' }));

    expect(await screen.findByText('등록했어요.')).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['createExemptionPeriod']);
    expect(rowIn('전체 면제 기간', '태풍 휴교')).toHaveTextContent(/9\/21 ~ 9\/27\s*지난 주간\s*태풍 휴교/);
    // 그 주 판정을 면제로 바꾸는 일은 서버가 한다(exemption.graphqls createExemptionPeriod) — 화면은 등록만 보낸다
    expect(backend.calls('createExemptionPeriod')[0]?.args).toEqual({ input: { weekStart: '2026-09-21', reason: '태풍 휴교' } });
  });

  it('[수정] → 기존 값이 채워지고 사유를 고쳐 저장한다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('전체 면제 기간', '중간고사 기간')).getByRole('button', { name: '수정: 10/19 ~ 10/25 면제' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 기간 수정' });
    expect(within(dialog).getByRole('combobox', { name: '주간' })).toHaveValue('2026-10-19');
    const reason = within(dialog).getByRole('textbox', { name: '사유' });
    expect(reason).toHaveValue('중간고사 기간');
    await user.clear(reason);
    await user.type(reason, '중간고사 1주차');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();
    expect(await screen.findByText('중간고사 1주차')).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['updateExemptionPeriod']);
  });
});

/* ---------- ⑤ 삭제 ---------- */

describe('AD-01 ②-3 ⑤ 면제 기간 삭제', () => {
  it('ACC-ADM-06: 판정 전 주 → 확인을 거쳐 행이 사라진다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('전체 면제 기간', '중간고사 기간 (2주차)')).getByRole('button', { name: '삭제: 10/26 ~ 11/1 면제' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 기간을 삭제할까요?' });
    expect(await within(dialog).findByText('삭제하면 이 주도 평소처럼 판정해요.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('region', { name: '재계산 미리보기' })).not.toBeInTheDocument();
    expect(mutationsSent()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: '삭제' }));

    expect(await screen.findByText('삭제했어요.')).toBeInTheDocument();
    await waitFor(() => expect(within(table('전체 면제 기간')).queryByText('중간고사 기간 (2주차)')).not.toBeInTheDocument());
    expect(mutationsSent()).toEqual(['deleteExemptionPeriod']);
  });

  const openDelete = async (user: ReturnType<typeof renderRoute>['user']) => {
    await user.click(within(rowIn('전체 면제 기간', '2학기 개강 주간')).getByRole('button', { name: '삭제: 9/7 ~ 9/13 면제' }));
    return screen.findByRole('dialog', { name: '면제 기간을 삭제할까요?' });
  };

  it('ACC-ADM-06: 지난 주 → 누가 어떻게 바뀌는지 먼저 보인다. [취소]면 그대로', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openDelete(user);
    const preview = within(await within(dialog).findByText('판정이 바뀌는 회원 2명').then((x) => x.closest('section') as HTMLElement));
    expect(preview.getByText('이 주의 판정이 면제 전 결과로 돌아가요.')).toBeInTheDocument();
    expect(preview.getByText('통과로 1명 · 미달로 1명')).toBeInTheDocument();
    expect(preview.getByText('면제로 남는 회원 4명: 처음부터 면제 3명 · 개인 면제 1명')).toBeInTheDocument();
    expect(preview.getByText('새로 벌칙 대상이 되는 회원이 1명 있어요.')).toBeInTheDocument();
    expect(preview.getByText('경고 2회 → 3회')).toBeInTheDocument();
    expect(backend.calls('previewExemptionPeriodChange').map((c) => c.args)).toEqual([{ id: '1', weekStart: null }]);
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(rowIn('전체 면제 기간', '2학기 개강 주간')).toBeInTheDocument();
    expect(mutationsSent()).toEqual([]);
  });

  it('ACC-ADM-06: 미리보기를 받지 못하면 지울 수 없고 [다시 시도]만 된다', async () => {
    backend.on('previewExemptionPeriodChange', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openDelete(user);
    expect(await within(dialog).findByText('미리보기를 불러오지 못했어요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '삭제' })).toBeDisabled();

    installExemptions(ew);
    await user.click(within(dialog).getByRole('button', { name: '다시 시도' }));
    expect(await within(dialog).findByText('판정이 바뀌는 회원 2명')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('삭제했어요.')).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['deleteExemptionPeriod']);
  });

  it('지난 주인데 미리보기가 모두 비면 바뀌는 회원이 없다고 한다 — 평소처럼 판정한다고 하지 않는다', async () => {
    ew.periodChange = { items: [], keptNotJudged: 0, keptPersonal: 0 };
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await openDelete(user);
    expect(await within(dialog).findByText('판정이 바뀌는 회원이 없어요.')).toBeInTheDocument();
    expect(within(dialog).queryByText('삭제하면 이 주도 평소처럼 판정해요.')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '삭제' })).toBeEnabled();
  });
});

/* ---------- ⑥ 옮기기 ---------- */

describe('AD-01 ②-3 ⑥ 면제 기간 옮기기', () => {
  /** 9/7 기간의 [수정] → 주를 바꿔 [저장]까지 */
  const moveTo = async (user: ReturnType<typeof renderRoute>['user'], weekStart: string) => {
    await user.click(within(rowIn('전체 면제 기간', '2학기 개강 주간')).getByRole('button', { name: '수정: 9/7 ~ 9/13 면제' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 기간 수정' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: '주간' }), weekStart);
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    return dialog;
  };

  it('옛 주와 새 주의 바뀌는 판정을 함께 보이고, 한 번 더 [저장]해야 옮긴다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await moveTo(user, '2026-09-21');
    expect(await within(dialog).findByText('9/7 ~ 9/13 → 9/21 ~ 9/27 · 2학기 개강 주간')).toBeInTheDocument();
    expect(within(dialog).getByText('앞의 주는 면제 전 결과로 돌아가고, 새 주는 면제가 돼요.')).toBeInTheDocument();
    expect(within(dialog).getByText('9/7 ~ 9/13 · 통과로 1명 · 미달로 1명')).toBeInTheDocument();
    expect(within(dialog).getByText('9/21 ~ 9/27 · 면제로 2명')).toBeInTheDocument();
    expect(within(dialog).getByText('9/7 ~ 9/13 면제 → 미달')).toBeInTheDocument();
    expect(within(dialog).getByText('9/21 ~ 9/27 미달 → 면제')).toBeInTheDocument();
    expect(backend.calls('previewExemptionPeriodChange').map((c) => c.args)).toEqual([{ id: '1', weekStart: '2026-09-21' }]);
    expect(backend.calls('previewExemptionPeriod')).toHaveLength(0);
    expect(mutationsSent()).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['updateExemptionPeriod']);
  });

  it('옮길 주가 이미 면제 기간이면 미리보기 전에 그 자리에서 막힌다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await moveTo(user, '2026-10-19');
    expect(await within(dialog).findByText('이미 면제 기간으로 등록된 주간이에요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: '주간' })).toHaveValue('2026-10-19');
    expect(mutationsSent()).toEqual([]);
  });

  it('미리보기를 받지 못하면 저장으로 넘어가지 않는다', async () => {
    backend.on('previewExemptionPeriodChange', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const dialog = await moveTo(user, '2026-09-21');
    await waitFor(() => expect(backend.calls('previewExemptionPeriodChange')).toHaveLength(1));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '저장' })).not.toHaveAttribute('aria-disabled'));
    expect(within(dialog).getByRole('combobox', { name: '주간' })).toHaveValue('2026-09-21');
    expect(mutationsSent()).toEqual([]);
  });

  it('그새 없어진 기간이면 알리고 창을 닫는다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    ew.periods = ew.periods.filter((p) => p.id !== '1');
    await moveTo(user, '2026-09-21');
    expect(await screen.findByText('이미 처리됐거나 없는 항목이에요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mutationsSent()).toEqual([]);
  });
});

/* ---------- ⑦ 개인 면제 요청 ---------- */

describe('AD-01 ②-3 ⑦ 개인 면제 요청', () => {
  it('ACC-ADM-08 승인: 판정 전 주는 바로 승인 → 행이 빠지고 대기 수 · 탭 배지가 1 준다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    expect(await screen.findByRole('link', { name: '면제 관리 2건' })).toBeInTheDocument();

    await user.click(within(rowIn('개인 면제 요청', '한동관 → 김철수')).getByRole('button', { name: '승인: 김철수 10/5 ~ 10/11' }));
    expect(await screen.findByText('승인했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(within(table('개인 면제 요청')).queryByText('한동관 → 김철수')).not.toBeInTheDocument());
    expect(await screen.findByText('대기 중인 요청 1건')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '면제 관리 1건' })).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['approvePersonalExemption']);
    expect(requestFx('5').status).toBe('APPROVED');
  });

  it('ACC-ADM-08 거절: 사유를 비우면 막히고 커서가 사유 칸으로 간다, 입력하면 행이 빠진다 (E-48)', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '거절: 조성민 9/28 ~ 10/4' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 거절할까요?' });

    await user.click(within(dialog).getByRole('button', { name: '거절' }));
    expect(await within(dialog).findByText('거절 사유를 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '거절 사유' })).toHaveFocus();
    expect(mutationsSent()).toEqual([]);

    await user.type(within(dialog).getByRole('textbox', { name: '거절 사유' }), '훈련 일정표를 첨부해 주세요.');
    await user.click(within(dialog).getByRole('button', { name: '거절' }));
    expect(await screen.findByText('거절했어요.')).toBeInTheDocument();
    await waitFor(() => expect(within(table('개인 면제 요청')).queryByText('한지우 → 조성민')).not.toBeInTheDocument());
    expect(mutationsSent()).toEqual(['rejectPersonalExemption']);
    // 요청한 팀장의 TM-08 ⑤에 "거절됨 · 사유: …"로 보일 값
    expect(backend.calls('rejectPersonalExemption')[0]?.args).toEqual({ id: '4', reason: '훈련 일정표를 첨부해 주세요.' });
  });

  it('거절 창을 열면 커서가 사유 칸에 있다', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '거절: 조성민 9/28 ~ 10/4' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 거절할까요?' });
    expect(within(dialog).getByRole('textbox', { name: '거절 사유' })).toHaveFocus();
  });

  it.each(['취소', 'Esc'])('거절 창을 %s로 닫으면 커서가 누른 [거절]로 돌아온다', async (how) => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '거절: 조성민 9/28 ~ 10/4' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 거절할까요?' });
    if (how === 'Esc') await user.keyboard('{Escape}');
    else await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '거절: 조성민 9/28 ~ 10/4' })).toHaveFocus();
    expect(mutationsSent()).toEqual([]);
  });

  // 흐름문구 20-9 R12 (20-4-2): 보류가 남은 회원은 경고 수를 비교하지 않는다 — '0회 → 0회'가 아니다
  it('흐름문구 21 T14: 거절 사유에 보이지 않는 글자만 → "거절 사유를 입력해 주세요." · 뮤테이션 0건', async () => {
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '거절: 조성민 9/28 ~ 10/4' }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 거절할까요?' });
    await user.type(within(dialog).getByRole('textbox', { name: '거절 사유' }), '\u2060\uFEFF');
    await user.click(within(dialog).getByRole('button', { name: '거절' }));
    expect(await within(dialog).findByText('거절 사유를 입력해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '거절 사유' })).toHaveFocus();
    expect(mutationsSent()).toEqual([]);
  });

  it('R12: 소급 미리보기가 보류(onHold)면 경고 줄이 "보류 중인 주가 있어 경고 수를 비교하지 않아요." (기간 · 승인 둘 다)', async () => {
    ew.retroImpact = { onHold: true, warningCountBefore: null, warningCountAfter: null, entersPenalty: false, leavesPenalty: false, recordOnly: false, affectedWeeks: 2 };
    requestFx('4').weekStart = '2026-09-21';
    const { user } = renderRoute('/admin/exemptions');
    await ready();
    const period = await openRegister(user, '2026-09-21', '태풍 휴교');
    const periodPreview = await within(period).findByRole('region', { name: '재계산 미리보기' });
    await waitFor(() => expect(within(periodPreview).getAllByText('보류 중인 주가 있어 경고 수를 비교하지 않아요.')).toHaveLength(2));
    expect(periodPreview).not.toHaveTextContent(/\d+회 → \d+회/);
    await user.click(within(period).getByRole('button', { name: '이전' }));
    await user.click(within(period).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '승인: 조성민 9/21 ~ 9/27' }));
    const approval = await screen.findByRole('dialog', { name: '면제를 승인할까요?' });
    const preview = await within(approval).findByRole('region', { name: '재계산 미리보기' });
    expect(await within(preview).findByText('보류 중인 주가 있어 경고 수를 비교하지 않아요.')).toBeInTheDocument();
    expect(preview).not.toHaveTextContent(/회 → /);
  });

  it('ACC-ADM-09: 판정이 끝난 주의 요청 → 영향 미리보기형을 거쳐 승인한다 (E-45)', async () => {
    requestFx('4').weekStart = '2026-09-21';
    const { user } = renderRoute('/admin/exemptions');
    await ready();

    await user.click(within(rowIn('개인 면제 요청', '한지우 → 조성민')).getByRole('button', { name: '승인: 조성민 9/21 ~ 9/27' }));
    const dialog = await screen.findByRole('dialog', { name: '면제를 승인할까요?' });
    expect(within(dialog).getByText('이 회원의 이후 경고가 다시 계산돼요. 진행할까요?')).toBeInTheDocument();
    const preview = await within(dialog).findByRole('region', { name: '재계산 미리보기' });
    await waitFor(() => expect(preview).toHaveTextContent(/경고\s*\d+회 → \d+회/));
    expect(mutationsSent()).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: '승인' }));
    expect(await screen.findByText('승인했어요.')).toBeInTheDocument();
    expect(mutationsSent()).toEqual(['approvePersonalExemption']);
    expect(backend.calls('approvePersonalExemption')[0]?.args).toEqual({ id: '4' });
  });

  it('ACC-ADM-10: 요청 주가 이미 면제 기간이면 행에서 알린다 (E-44)', async () => {
    requestFx('5').weekStart = '2026-10-19';
    renderRoute('/admin/exemptions');
    await ready();
    expect(rowIn('개인 면제 요청', '한동관 → 김철수')).toHaveTextContent('이 주간은 이미 면제 기간이에요. 따로 승인하지 않아도 돼요.');
    expect(rowIn('개인 면제 요청', '한지우 → 조성민')).not.toHaveTextContent('이미 면제 기간');
  });
});

/* ---------- 빈 상태 ---------- */

describe('AD-01 ②-3 빈 상태', () => {
  it('ACC-ADM-11: 면제 기간 0 · 대기 요청 0이면 문구 하나 + [면제 기간 등록]', async () => {
    ew.periods = [];
    ew.requests = ew.requests.filter((e) => e.status !== 'PENDING');
    const { user } = renderRoute('/admin/exemptions');
    expect(await screen.findByText('면제 기간과 대기 중인 요청이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: '면제 기간 등록' });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0] as HTMLElement);
    expect(await screen.findByRole('dialog', { name: '면제 기간 등록' })).toBeInTheDocument();
  });

  it('R3: 빈 상태의 [처리한 요청 보기] → 승인함 목록과 [요청 상태] 필터가 보인다', async () => {
    ew.periods = [];
    ew.requests = ew.requests.map((e, i) => (i === 0 ? { ...e, status: 'APPROVED' as const } : e)).filter((e) => e.status !== 'PENDING');
    const { user } = renderRoute('/admin/exemptions');
    await user.click(await screen.findByRole('button', { name: '처리한 요청 보기' }));
    expect(await screen.findByRole('combobox', { name: '요청 상태' })).toHaveValue('APPROVED');
    expect(await screen.findByRole('table', { name: '개인 면제 요청' })).toBeInTheDocument();
  });

  it('처리한 요청: [요청 상태]에서 "거절함"을 고르면 거절 사유와 함께 보이고, 승인 · 거절 버튼은 없다', async () => {
    ew.requests[0] = { ...ew.requests[0]!, status: 'REJECTED', rejectReason: '증빙이 없어요.' };
    const { user } = renderRoute('/admin/exemptions');
    await screen.findByRole('table', { name: '개인 면제 요청' });
    await user.selectOptions(screen.getByRole('combobox', { name: '요청 상태' }), 'REJECTED');
    const table = await screen.findByRole('table', { name: '개인 면제 요청' });
    await waitFor(() => expect(within(table).getByText('증빙이 없어요.')).toBeInTheDocument());
    // 관리자 화면의 배지는 '거절함'(화면정의서 AD-01 면제 관리). 팀 화면 TM-08 ⑤의 '거절됨'과 일부러 다르다
    expect(within(table).getByText('거절함')).toBeInTheDocument();
    expect(within(table).queryByText('거절됨')).not.toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: /승인|거절/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: '요청 상태' }), 'APPROVED');
    expect(await screen.findByText('승인한 요청이 없어요.')).toBeInTheDocument();
  });

  it('한쪽만 비면 그 섹션만 빈 문구', async () => {
    ew.requests = ew.requests.filter((e) => e.status !== 'PENDING');
    renderRoute('/admin/exemptions');
    expect(await screen.findByText('대기 중인 요청이 없어요.')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: '전체 면제 기간' })).toBeInTheDocument();
  });
});

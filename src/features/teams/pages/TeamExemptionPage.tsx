import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@apollo/client/react';
import type { TeamExemptionQueryQuery } from '@/gql/graphql';
import { useTeamScope } from '@/guards';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock, useViewer, useWriteField } from '@/session';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { formatWeekRange } from '@/shared/lib/format';
import { addDays } from '@/shared/lib/kst';
import { isBlankText, LIMITS, trimBlank, validateReason } from '@/shared/lib/validators';
import {
  Button,
  Card,
  EmptyState,
  Hint,
  PageContainer,
  PageSkeleton,
  PageTitle,
  Pill,
  QueryBoundary,
  RowItem,
  RowList,
  SectionHeader,
  Select,
  TextArea,
  useConfirm,
} from '@/shared/ui';
import { TeamExemptionQuery, TeamRequestExemptionMutation } from '../api';
import { useCancelExemption } from '../hooks';
import { requestStatusBadge, TEAM_COPY } from '../lib';
import s from './TeamPages.module.css';

type ExemptionTeam = NonNullable<TeamExemptionQueryQuery['team']>;
type ExemptionRequest = ExemptionTeam['exemptionRequests'][number];

const MEMBER_SELECT_ID = 'exemption-member';
const validateExemptionReason = validateReason('사유', LIMITS.exemptionReason);

type Errors = { member?: string | null; week?: string | null; reason?: string | null };

/** ①~④ 요청 폼 */
function RequestForm({ team }: { team: ExemptionTeam }) {
  const { team: scopeTeam } = useTeamScope();
  const viewer = useViewer();
  const clock = useClock();
  const thisWeek = clock.currentWeekStart;
  const nextWeek = addDays(thisWeek, 7);

  const [memberId, setMemberId] = useState('');
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useWriteField('short', !isBlankText(reason));

  // ① 이 팀 팀원 + 본인 (팀장도 팀원 목록에 있다)
  const memberOptions = [
    { value: '', label: '대상을 골라 주세요' },
    ...team.members.map((x) => ({
      value: x.member.id,
      label: x.member.id === viewer.memberId ? `${x.member.nickname} (나)` : x.member.nickname,
    })),
  ];
  // ② 주 단위 · 이번 주와 다음 주 (서버 clock 기준)
  const weekOptions = [
    { value: thisWeek, label: `${formatWeekRange(thisWeek)} (이번 주)` },
    { value: nextWeek, label: `${formatWeekRange(nextWeek)} (다음 주)` },
  ];

  const [requestExemption] = useMutation(TeamRequestExemptionMutation);
  const request = useAction(
    (input: { memberId: string; weekStart: string; reason: string }) =>
      requestExemption({
        variables: { input: { teamId: scopeTeam.id, ...input } },
        refetchQueries: ['TeamExemptionQuery'],
        awaitRefetchQueries: true,
      }),
    {
      // E-44: 전체 면제 기간과 겹치면 안내 문구로 알린다 (요청 보관 여부는 서버 결과대로)
      success: (r) => (r.data?.requestPersonalExemption.overlapsExemptionPeriod ? TEAM_COPY.overlapsExemptionPeriod : TEAM_COPY.requested),
      onError: (e) => {
        if (e.code === 'EXEMPTION_DUPLICATE') {
          setErrors({ week: '이미 요청한 주간이에요.' });
          return true;
        }
        if (e.code === 'VALIDATION_FAILED') {
          if (e.field === 'memberId') setErrors({ member: '대상을 다시 골라 주세요.' });
          else if (e.field === 'weekStart') setErrors({ week: '주간을 다시 골라 주세요.' });
          else setErrors({ reason: validateExemptionReason(reason) ?? '사유를 다시 확인해 주세요.' });
          return true;
        }
        return false;
      },
    },
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (request.pending) return;
    const next: Errors = {
      member: memberId ? null : '대상을 골라 주세요.',
      reason: validateExemptionReason(reason),
    };
    setErrors(next);
    if (next.member) {
      document.getElementById(MEMBER_SELECT_ID)?.focus();
      return;
    }
    if (next.reason) {
      reasonRef.current?.focus();
      return;
    }
    const res = await request.run({ memberId, weekStart, reason: trimBlank(reason) });
    if (res !== undefined) {
      setMemberId('');
      setReason('');
    }
  };

  return (
    <Card>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <Select
          id={MEMBER_SELECT_ID}
          label="대상"
          required
          options={memberOptions}
          value={memberId}
          error={errors.member}
          onChange={(e) => {
            setMemberId(e.target.value);
            setErrors((x) => ({ ...x, member: null }));
          }}
        />
        <Select
          label="주간"
          required
          options={weekOptions}
          value={weekStart}
          error={errors.week}
          onChange={(e) => {
            setWeekStart(e.target.value);
            setErrors((x) => ({ ...x, week: null }));
          }}
        />
        <TextArea
          ref={reasonRef}
          label="사유"
          required
          value={reason}
          rows={4}
          maxLength={LIMITS.exemptionReason}
          counter
          hint="관리자가 판단할 근거를 적어 주세요."
          error={errors.reason}
          onChange={(e) => {
            setReason(e.target.value);
            setErrors((x) => ({ ...x, reason: null }));
          }}
        />
        <div className={s.formActions}>
          <Button type="submit" loading={request.pending}>
            면제 요청하기
          </Button>
        </div>
      </form>
      <Hint>승인되면 그 회원은 그 주 판정에서 빠져요.</Hint>
    </Card>
  );
}

type CancelState = { busy: boolean; loading: boolean; onCancel: () => void };

/**
 * ⑤ 요청 한 줄: "{대상} · {주차} · {상태}". 거절 사유 · 안내는 늘 새 줄이다 (시각규격 31절 4항).
 * [취소]는 서버가 취소할 수 있다고 한 줄(canCancel)에만 — 화면이 상태나 날짜로 따로 계산하지 않는다 (흐름문구 46-2)
 */
function RequestRow({ request, cancel }: { request: ExemptionRequest; cancel: CancelState }) {
  const badge = requestStatusBadge(request.status);
  const dot = (
    <span className={s.dot} aria-hidden="true">
      ·
    </span>
  );
  return (
    <RowItem
      alignTop
      right={
        request.canCancel ? (
          <Button
            variant="outline"
            size="sm"
            disabled={cancel.busy && !cancel.loading}
            loading={cancel.loading}
            aria-label={TEAM_COPY.exemptionCancelLabel(request.member.nickname, formatWeekRange(request.weekStart))}
            onClick={cancel.onCancel}
          >
            취소
          </Button>
        ) : undefined
      }
    >
      <div className={s.requestBody}>
        <p className={s.requestLine}>
          <b className={s.requestName}>{request.member.nickname}</b>
          {dot}
          <span>{formatWeekRange(request.weekStart)}</span>
          {badge ? (
            <>
              {dot}
              <Pill tone={badge.tone} icon={badge.icon}>
                {badge.label}
              </Pill>
            </>
          ) : null}
        </p>
        {/* E-48 거절 사유 (관리자 입력) */}
        {request.rejectReason ? <p className={s.requestReason}>사유: {request.rejectReason}</p> : null}
        {request.overlapsExemptionPeriod ? <p className={s.requestNote}>{TEAM_COPY.overlapsExemptionPeriod}</p> : null}
      </div>
    </RowItem>
  );
}

/** ⑤ 요청 목록 + [취소] (흐름문구 46절) */
function RequestList({ requests, refresh }: { requests: ExemptionRequest[]; refresh: () => Promise<unknown> }) {
  const confirm = useConfirm();
  const cancel = useCancelExemption(refresh);
  const titleRef = useRef<HTMLSpanElement>(null);

  const onCancel = async (r: ExemptionRequest) => {
    const approved = r.status === 'APPROVED';
    const copy = approved ? TEAM_COPY.cancelApproved : TEAM_COPY.cancelPending;
    const ok = await confirm({
      title: copy.title,
      body: approved ? (
        <Sentences items={TEAM_COPY.cancelApprovedBody(r.member.nickname, formatWeekRange(r.weekStart), r.overlapsExemptionPeriod)} />
      ) : (
        TEAM_COPY.cancelPending.body
      ),
      describeBody: true,
      confirmLabel: copy.confirm,
      // [취소] 옆의 [요청 취소]와 헷갈리지 않게 왼쪽은 '닫기'
      cancelLabel: '닫기',
      tone: approved ? 'danger' : 'primary',
    });
    if (!ok) return;
    await cancel.run(r.id, copy.done);
    // 누른 [취소]가 사라졌으면 커서를 구역 제목에 둔다. 연결 오류로 남아 있으면 그 버튼 그대로다
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body) titleRef.current?.focus();
    });
  };

  return (
    <section className={s.section} aria-labelledby="exemption-list-heading">
      <SectionHeader
        id="exemption-list-heading"
        title={
          <span ref={titleRef} tabIndex={-1} className={s.focusTarget}>
            요청 목록
          </span>
        }
      />
      {requests.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="요청한 면제가 없어요."
          action={
            <Button variant="outline" onClick={() => document.getElementById(MEMBER_SELECT_ID)?.focus()}>
              면제 요청하기
            </Button>
          }
        />
      ) : (
        <RowList ariaLabel="요청 목록">
          {requests.map((r) => (
            <RequestRow
              key={r.id}
              request={r}
              cancel={{ busy: cancel.pending, loading: cancel.pendingId === r.id, onCancel: () => void onCancel(r) }}
            />
          ))}
        </RowList>
      )}
    </section>
  );
}

/** TM-08 개인 면제 요청 (화면설계서 5-1-17). 팀장만 (RequireTeamLeader) */
export default function TeamExemptionPage() {
  const { team } = useTeamScope();
  useDocumentTitle(`개인 면제 요청 · ${team.name}`);
  const q = useQuery(TeamExemptionQuery, { variables: { id: team.id } });

  return (
    <PageContainer width="md">
      <PageTitle title="개인 면제 요청" sub={team.name} />
      <QueryBoundary
        loading={q.loading}
        error={q.error}
        data={q.data?.team}
        onRetry={() => {
          q.refetch().catch(() => undefined);
        }}
        skeleton={<PageSkeleton />}
      >
        {(t) => (
          <>
            <RequestForm team={t} />
            <RequestList requests={t.exemptionRequests} refresh={() => q.refetch().catch(() => undefined)} />
          </>
        )}
      </QueryBoundary>
    </PageContainer>
  );
}

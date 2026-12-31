import { useEffect, useId, useRef, useState } from 'react';
import { useMutation } from '@apollo/client/react';
import { INVITE_TEAMS_MAX } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { TEAM_COPY } from '@/features/teams/lib';
import type { ProfileQueryQuery } from '@/gql/graphql';
import { normalizeError, useAction } from '@/shared/api';
import { Button, CheckCard, Icon, Modal, useToast, type CheckCardResult } from '@/shared/ui';
import { ProfileInviteToTeamMutation } from '../api';
import { INVITE_COPY, inviteSummary, refusalOf, stopReason, type InviteSummary } from '../invite';
import s from './inviteDialogs.module.css';

export type InviteOption = NonNullable<NonNullable<ProfileQueryQuery['member']>['inviteOptions']>[number];
type Invitee = { id: string; nickname: string };

/** 초대 가능 팀 1개 — 확인창 (흐름문구 29-3 ③ ④, 시각규격 22-6 · 22-8). onClose(true) = 초대 상태가 바뀌었으니 프로필을 다시 받는다 */
export function InviteConfirmDialog({ member, team, onClose }: { member: Invitee; team: InviteOption; onClose: (changed: boolean) => void }) {
  const toast = useToast();
  const sendRef = useRef<HTMLButtonElement>(null);
  const [send] = useMutation(ProfileInviteToTeamMutation);
  const invite = useAction(() => send({ variables: { teamId: team.teamId, memberId: member.id } }), {
    success: TEAM_COPY.invited,
    rateLimit: 'inviteToTeam',
    // 그새 바뀐 상태는 창을 닫고 안내 토스트. 빈도 제한 · 연결 끊김 · 서버 오류는 창을 둔 채 다시 누를 수 있게 한다
    onError: (e) => {
      const text = e.code === 'INVITEE_NOT_FOUND' ? INVITE_COPY.memberUnavailable : refusalOf(e)?.toast;
      if (!text) return false;
      toast.info(text);
      onClose(true);
      return true;
    },
  });
  // 처리 중에 꺼진 버튼은 커서를 잃는다 — 거절되면 [초대]에 그대로 둔다(35-3)
  useEffect(() => {
    if (invite.error) sendRef.current?.focus();
  }, [invite.error]);

  return (
    <Modal
      open
      size="sm"
      title={INVITE_COPY.confirmTitle(team.teamName)}
      locked={invite.pending}
      onClose={() => onClose(false)}
      footer={
        <>
          <Button variant="outline" disabled={invite.pending} onClick={() => onClose(false)}>
            취소
          </Button>
          <Button
            ref={sendRef}
            loading={invite.pending}
            onClick={() => void invite.run().then((r) => (r === undefined ? undefined : onClose(true)))}
          >
            {INVITE_COPY.send}
          </Button>
        </>
      }
    >
      <Sentences items={[INVITE_COPY.accept(member.nickname)]} />
    </Modal>
  );
}

/** 이 창에서 보내 본 팀의 결과. stopped = 막혔거나 그 뒤라 보내지 않음(다시 고를 수 있다) */
type RowResult = { state: 'sent' | 'refused' | 'stopped'; text: string };
const toCardResult = (r: RowResult | undefined): CheckCardResult | undefined => (r ? { tone: r.state === 'sent' ? 'ok' : 'no', text: r.text } : undefined);

/**
 * 초대 가능 팀 2개 이상 — 팀 고르기 창 (흐름문구 29-13, 시각규격 22-7).
 * teams · waiting은 창을 연 때의 목록이다: 창이 열린 동안 프로필을 다시 받아도 줄 차례 · 글자를 옮기지 않는다(⑤).
 * onSent = 한 차례가 끝났는데 창이 열려 있음 → 프로필만 다시 받는다. onClose(true) = 닫고 다시 받는다
 */
export function InvitePickDialog({
  member,
  teams,
  waiting,
  onSent,
  onClose,
}: {
  member: Invitee;
  teams: readonly InviteOption[];
  waiting: readonly InviteOption[];
  onSent: () => void;
  onClose: (changed: boolean) => void;
}) {
  const toast = useToast();
  const errorId = `${useId()}-error`;
  const [send] = useMutation(ProfileInviteToTeamMutation);
  /** 고른 차례대로 — 11개 이상이면 첫 번째로 고른 줄로 커서를 옮긴다(③) */
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [results, setResults] = useState<ReadonlyMap<string, RowResult>>(new Map());
  const [summary, setSummary] = useState<InviteSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** 끝난 차례 수. 창이 열린 채 끝났을 때만 는다 */
  const [round, setRound] = useState(0);

  const inputs = useRef(new Map<string, HTMLInputElement>());
  const sendRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const isOpenRow = (id: string) => (results.get(id)?.state ?? 'stopped') === 'stopped';
  const canSend = teams.some((t) => isOpenRow(t.teamId));
  const firstFailed = teams.find((t) => (results.get(t.teamId)?.state ?? 'sent') !== 'sent')?.teamId;

  // 한 차례가 끝나면: 커서는 오른쪽 버튼에 그대로(없어졌으면 [닫기]), 못 보낸 첫 줄이 목록 안에 보이게
  const firstFailedRef = useRef(firstFailed);
  useEffect(() => {
    firstFailedRef.current = firstFailed;
  });
  useEffect(() => {
    if (round === 0) return;
    (sendRef.current ?? closeRef.current)?.focus({ preventScroll: true });
    const row = firstFailedRef.current ? inputs.current.get(firstFailedRef.current) : undefined;
    row?.closest('label')?.scrollIntoView({ block: 'nearest' });
  }, [round]);

  const toggle = (id: string, on: boolean) => {
    setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
    setError(null);
  };

  const submit = async () => {
    if (busy) return;
    if (picked.length === 0) {
      setError(INVITE_COPY.pickNone);
      const first = teams.find((t) => isOpenRow(t.teamId));
      if (first) inputs.current.get(first.teamId)?.focus();
      return;
    }
    if (picked.length > INVITE_TEAMS_MAX) {
      setError(INVITE_COPY.pickTooMany);
      inputs.current.get(picked[0]!)?.focus();
      return;
    }
    setBusy(true);
    const next = new Map(results);
    const targets = teams.filter((t) => picked.includes(t.teamId)).map((t) => t.teamId);
    let reason: string | null = null;
    // 목록 차례대로 하나씩 — 막히면 그 뒤를 보내지 않는다(④)
    for (const [i, teamId] of targets.entries()) {
      try {
        await send({ variables: { teamId, memberId: member.id } });
        next.set(teamId, { state: 'sent', text: INVITE_COPY.rowSent });
      } catch (err) {
        const e = normalizeError(err);
        if (e.code === 'INVITEE_NOT_FOUND') {
          toast.info(INVITE_COPY.memberUnavailable);
          onClose(true);
          return;
        }
        const refusal = refusalOf(e);
        if (refusal) {
          next.set(teamId, { state: 'refused', text: refusal.row });
          continue;
        }
        reason = stopReason(e);
        for (const rest of targets.slice(i)) next.set(rest, { state: 'stopped', text: INVITE_COPY.rowStopped });
        break;
      }
    }
    const sent = [...next.values()].filter((r) => r.state === 'sent').length;
    const failed = next.size - sent;
    if (failed === 0) {
      toast.success(INVITE_COPY.sentAll(sent));
      onClose(true);
      return;
    }
    setResults(next);
    setPicked(picked.filter((id) => next.get(id)?.state === 'stopped'));
    setSummary(inviteSummary(sent, failed, reason));
    setBusy(false);
    setRound((n) => n + 1);
    onSent();
  };

  return (
    <Modal
      open
      size="sm"
      title={INVITE_COPY.pickTitle}
      locked={busy}
      onClose={() => onClose(false)}
      footer={
        <>
          <Button ref={closeRef} variant="outline" disabled={busy} onClick={() => onClose(false)}>
            {/* 한 차례 뒤에는 이미 보낸 초대를 거두는 것으로 읽히지 않게 [닫기] */}
            {summary ? '닫기' : '취소'}
          </Button>
          {canSend ? (
            <Button ref={sendRef} loading={busy} onClick={() => void submit()}>
              {INVITE_COPY.sendMany(picked.length)}
            </Button>
          ) : null}
        </>
      }
    >
      {summary ? null : (
        <p className={s.lead}>
          <Sentences items={[INVITE_COPY.accept(member.nickname), INVITE_COPY.pickMany]} />
        </p>
      )}
      {/* 알림 영역은 처음부터 그려 두고 내용만 바꾼다 — 그래야 한 차례가 끝날 때 읽힌다 */}
      <div role="status">
        {summary ? (
          <p className={s.summary}>
            {summary.counts.length > 0 ? (
              <b>
                <Sentences items={summary.counts} />
              </b>
            ) : null}
            {summary.counts.length > 0 && summary.reason.length > 0 ? ' ' : null}
            <Sentences items={summary.reason} />
          </p>
        ) : null}
      </div>
      <div role="group" aria-label={INVITE_COPY.pickTitle} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}>
        <div className={s.list}>
          {teams.map((t) => {
            const result = results.get(t.teamId);
            const open = isOpenRow(t.teamId);
            return (
              <CheckCard
                key={t.teamId}
                ref={(el) => {
                  if (el) inputs.current.set(t.teamId, el);
                  else inputs.current.delete(t.teamId);
                }}
                title={t.teamName}
                checked={open ? picked.includes(t.teamId) : result?.state === 'sent'}
                disabled={!open}
                busy={busy}
                result={toCardResult(result)}
                onChange={(on) => toggle(t.teamId, on)}
              />
            );
          })}
          {waiting.map((t) => (
            <CheckCard key={t.teamId} title={INVITE_COPY.waitingRow(t.teamName)} checked={false} disabled onChange={() => undefined} />
          ))}
        </div>
        {error ? (
          <p id={errorId} className={s.err}>
            <Icon name="alert" size={13} />
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

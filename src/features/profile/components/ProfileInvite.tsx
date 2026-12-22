import { useEffect, useRef, useState, type RefObject } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { useCancelInvitation } from '@/features/teams/hooks';
import { Button, VisuallyHidden } from '@/shared/ui';
import { ProfileQuery } from '../api';
import { INVITE_COPY } from '../invite';
import s from '../profile.module.css';
import { InviteConfirmDialog, InvitePickDialog, type InviteOption } from './InviteDialogs';

const NO_OPTIONS: readonly InviteOption[] = [];

/**
 * 남의 프로필 ② — [팀에 초대] · 팀마다 '초대 대기 중 · {팀 이름}' · 내가 보낸 초대의 [초대 취소]
 * (흐름문구 29-3 · 29-12 ① · 29-13, 시각규격 22-5). 초대할 팀도 대기 중 팀도 없으면 아무것도 그리지 않는다.
 * fallbackRef = 버튼도 대기 줄도 남지 않았을 때 커서가 갈 곳(이름)
 */
export function ProfileInvite({
  member,
  options: given,
  fallbackRef,
}: {
  member: { id: string; nickname: string };
  options: readonly InviteOption[] | null | undefined;
  fallbackRef: RefObject<HTMLElement | null>;
}) {
  const client = useApolloClient();
  const options = given ?? NO_OPTIONS;
  const teams = options.filter((o) => !o.invited);
  const waiting = options.filter((o) => o.invited);
  /** 창을 연 때의 목록 */
  const [dialog, setDialog] = useState<{ teams: readonly InviteOption[]; waiting: readonly InviteOption[] } | null>(null);

  const inviteRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  /** 커서를 돌려줄 일이 생기면 채운다. from = 누른 버튼 — 창이 열린 사이 사라졌으면 null */
  const restore = useRef<{ from: HTMLButtonElement | null } | null>(null);
  const [settled, setSettled] = useState(0);

  // 다시 받기가 실패해도(연결 끊김) 보이던 프로필을 오류 화면으로 바꾸지 않는다 — 캐시만 새 값으로 쓴다
  const refresh = () => client.query({ query: ProfileQuery, variables: { id: member.id }, fetchPolicy: 'network-only' }).catch(() => undefined);
  const cancel = useCancelInvitation(refresh);

  // 누른 버튼이 사라지거나 꺼져 커서를 잃었으면: 누른 버튼 → [팀에 초대] → 첫 대기 줄 → 이름 (29-3 ④ · 29-12 ①).
  // 그사이 회원이 다른 곳으로 옮겼으면 건드리지 않는다
  useEffect(() => {
    if (!restore.current || dialog) return;
    const { from } = restore.current;
    const active = document.activeElement;
    const lost = !active || active === document.body || (active instanceof HTMLButtonElement && active.disabled);
    if (!lost) return;
    const target = from?.isConnected && !from.disabled ? from : (inviteRef.current ?? (listRef.current?.firstElementChild as HTMLElement | null) ?? fallbackRef.current);
    target?.focus();
  }, [given, settled, dialog, fallbackRef]);

  const close = (changed: boolean) => {
    restore.current = { from: inviteRef.current };
    setDialog(null);
    if (changed) void refresh().then(() => setSettled((n) => n + 1));
  };

  const only = dialog?.teams.length === 1 ? dialog.teams[0] : undefined;
  return (
    <>
      {teams.length > 0 ? (
        <div className={s.actions}>
          <Button ref={inviteRef} variant="outline" size="sm" onClick={() => setDialog({ teams, waiting })}>
            {INVITE_COPY.button}
          </Button>
        </div>
      ) : null}
      {waiting.length > 0 ? (
        <ul ref={listRef} className={s.pends}>
          {waiting.map(({ teamId, teamName, myInvitationId }) => (
            <li key={teamId} className={s.pend} tabIndex={-1}>
              <span>{INVITE_COPY.waiting(teamName)}</span>
              {myInvitationId ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={cancel.pending}
                  loading={cancel.pendingId === myInvitationId}
                  onClick={(e) => {
                    restore.current = { from: e.currentTarget };
                    void cancel.run(myInvitationId).then(() => setSettled((n) => n + 1));
                  }}
                >
                  {INVITE_COPY.cancel}
                  <VisuallyHidden>, {teamName}</VisuallyHidden>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {only ? (
        <InviteConfirmDialog member={member} team={only} onClose={close} />
      ) : dialog ? (
        <InvitePickDialog member={member} teams={dialog.teams} waiting={dialog.waiting} onSent={() => void refresh()} onClose={close} />
      ) : null}
    </>
  );
}

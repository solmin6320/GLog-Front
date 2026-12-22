import { useCallback, useState } from 'react';
import type { ApolloCache, Reference } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { MSG } from '@/domain/messages';
import { normalizeError, useAction } from '@/shared/api';
import { useToast } from '@/shared/ui';
import { TeamCancelInvitationMutation } from './api';
import { TEAM_COPY } from './lib';

/** 클립보드 복사 + 토스트 "복사했어요." (TM-02 ⑤ · TM-06 ①) */
export function useCopyText(): (text: string) => Promise<void> {
  const toast = useToast();
  return useCallback(
    async (text: string) => {
      try {
        if (!navigator.clipboard) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(text);
        toast.success(MSG.copied);
      } catch {
        toast.error(TEAM_COPY.copyFailed);
      }
    },
    [toast],
  );
}

/**
 * 보낸 초대 거두기 — 팀 관리 ③ [취소] · 프로필 [초대 취소]가 같은 일 · 같은 글자다 (흐름문구 29-12 ①, 동일성 ①). 확인 없이 바로.
 * 그새 끝난 초대(NOT_FOUND)는 안내 토스트. 두 경우 모두 refresh로 다시 받은 뒤 끝난다(refresh는 던지지 않아야 한다).
 */
export function useCancelInvitation(refresh: () => Promise<unknown>): {
  run: (invitationId: string) => Promise<void>;
  pending: boolean;
  /** 지금 거두는 중인 초대 */
  pendingId: string | null;
} {
  const toast = useToast();
  const [cancelInvitation] = useMutation(TeamCancelInvitationMutation);
  const [lastId, setLastId] = useState<string | null>(null);
  const { run: act, pending } = useAction(async (invitationId: string) => {
    let ended = false;
    try {
      await cancelInvitation({ variables: { invitationId } });
    } catch (err) {
      if (normalizeError(err).code !== 'NOT_FOUND') throw err;
      ended = true;
    }
    if (ended) toast.info(TEAM_COPY.inviteEnded);
    else toast.success(TEAM_COPY.inviteCanceled);
    await refresh();
  });
  const run = async (invitationId: string) => {
    setLastId(invitationId);
    await act(invitationId);
  };
  return { run, pending, pendingId: pending ? lastId : null };
}

/** 내 팀 목록(myTeams)에서 그 팀을 뺀다 — 나가기 · 삭제 직후 TM-01이 옛 카드를 잠깐 그리지 않게 */
export function removeFromMyTeams(cache: ApolloCache, teamId: string): void {
  cache.modify({
    fields: {
      myTeams(existing: readonly Reference[] | undefined, { readField }) {
        return (existing ?? []).filter((ref) => readField('id', ref) !== teamId);
      },
    },
  });
}

/**
 * 팀 만들기 · 참가 · 초대 수락 뒤 캐시의 이번 주(myWeek, 주차 인자 전부)를 지운다 (Q-04 19-5 D 막기).
 * 팀이 없던 주의 옛 myWeek(inTeam=false → NO_TEAM)가 남으면 홈 · 주간 활동이 '팀 없음' 주로 그린다. 지우면 다음에 화면이 서버에서 다시 받는다.
 * 나간 뒤에는 부르지 않는다 — 이번 주 inTeam은 그대로 true다.
 */
export function forgetMyWeek(cache: ApolloCache): void {
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'myWeek' });
  cache.gc();
}

/**
 * 나가기 · 삭제로 볼 수 없게 된 팀을 캐시에서 지운다. **화면을 떠난 뒤에** 부른다 —
 * 그 팀 화면(TeamScope)이 살아 있을 때 지우면 다시 불러 403이 잠깐 보인다. 뒤로 가기로 돌아오면 서버가 다시 판단한다.
 */
export function useForgetTeam(): (teamId: string) => void {
  const client = useApolloClient();
  return useCallback(
    (teamId: string) => {
      client.cache.evict({ id: client.cache.identify({ __typename: 'Team', id: teamId }) });
      client.cache.gc();
    },
    [client],
  );
}

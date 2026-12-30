import { useApolloClient, useMutation } from '@apollo/client/react';
import { useNavigate } from 'react-router';
import { messageFor } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { useTeamScope, type NextLeader } from '@/guards';
import { TeamScopeQuery } from '@/guards/api';
import { normalizeError, useAction } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { useConfirm, useToast } from '@/shared/ui';
import { REFRESH_SESSION, TeamLeaveMutation } from './api';
import { LeaderLeaveBody } from './components/LeaderLeaveBody';
import { removeFromMyTeams, useForgetTeam } from './hooks';
import { TEAM_COPY } from './lib';

/** left = 나왔다 · gone = 팀이 없어졌다(둘 다 내 팀으로 간다) · stay = 나가지 못해 화면에 남는다 */
type Outcome = 'left' | 'gone' | 'stay';

/**
 * [팀 나가기] — TM-05(팀원 · 팀장)와 TM-06(팀장)이 이것 하나를 쓴다. 두 곳의 확인창 · 토스트 · 이동이 같다 (흐름문구 30-4 · 30-5 · 30-8).
 * 팀장이 나가면 서버가 nextLeader에게 팀장을 넘긴다. 자진 탈퇴는 경고를 유지한다.
 * refreshScreen = 이어받을 사람이 없다고 거절되면 그 화면이 보이는 팀 값을 다시 받는 일(팀 머리 값은 여기서 받는다).
 */
export function useLeaveTeam(refreshScreen: () => Promise<unknown>): {
  /** 나갈 수 있는가. 혼자이거나 이어받을 사람이 없는 팀장 · 팀원이 아닌 사람은 false */
  canLeave: boolean;
  pending: boolean;
  /** 확인창부터 이동까지. 화면에 남으면 'stay', 취소했거나 공용 오류면 undefined */
  leave: () => Promise<Outcome | undefined>;
} {
  const { team } = useTeamScope();
  const teamId = team.id;
  const isLeader = team.viewerRole === 'LEADER';
  const nextLeader = isLeader && team.memberCount > 1 ? team.nextLeader : null;

  const confirm = useConfirm();
  const navigate = useNavigate();
  const toast = useToast();
  const client = useApolloClient();
  const forgetTeam = useForgetTeam();
  const [leaveTeam] = useMutation(TeamLeaveMutation);

  const teamGone = async (): Promise<Outcome> => {
    removeFromMyTeams(client.cache, teamId);
    toast.error(messageFor({ code: 'TEAM_GONE' }));
    // 마지막 팀이었을 수 있다 — 소속 여부를 다시 받는다
    await client.query({ ...REFRESH_SESSION, fetchPolicy: 'network-only' }).catch(() => undefined);
    return 'gone';
  };

  /** 그새 이어받을 사람이 없어졌다 — 다시 받은 뒤 까닭을 고른다 (흐름문구 40-8 · 40-13 M17) */
  const noSuccessor = async (): Promise<Outcome> => {
    const [scope] = await Promise.allSettled([
      client.query({ query: TeamScopeQuery, variables: { id: teamId }, fetchPolicy: 'network-only' }),
      refreshScreen(),
    ]);
    const fresh = scope.status === 'fulfilled' ? scope.value.data?.team : undefined;
    if (fresh === null) return teamGone();
    // 다시 받지 못했으면 혼자인지 모른다 — 둘 다에서 맞는 말을 쓴다
    toast.error(fresh?.memberCount === 1 ? messageFor({ code: 'LAST_MEMBER' }) : TEAM_COPY.leaveNoSuccessor);
    return 'stay';
  };

  const action = useAction(async (successor: NextLeader | null): Promise<Outcome> => {
    try {
      await leaveTeam({
        variables: { teamId },
        refetchQueries: [REFRESH_SESSION],
        awaitRefetchQueries: true,
        update: (cache) => removeFromMyTeams(cache, teamId),
      });
    } catch (err) {
      const { code } = normalizeError(err);
      if (code === 'LAST_MEMBER') return noSuccessor();
      if (code === 'NOT_FOUND') return teamGone();
      throw err;
    }
    toast.success(successor ? TEAM_COPY.leaderLeaveDone(successor.nickname) : TEAM_COPY.leaveDone);
    return 'left';
  });

  const leave = async () => {
    const ok = await confirm({
      title: '팀에서 나갈까요?',
      // 경고 · 판정 문장은 마지막 팀이든 아니든 참 — 자진 탈퇴한 팀은 그 주 카테고리에 남는다 (Q-04 19-4 ③)
      ...(nextLeader
        ? { body: <LeaderLeaveBody nextLeader={nextLeader} />, describeBody: true }
        : { body: <Sentences items={TEAM_COPY.leaveNote} /> }),
      confirmLabel: '나가기',
      tone: 'danger',
    });
    if (!ok) return undefined;
    const outcome = await action.run(nextLeader);
    if (outcome === 'left' || outcome === 'gone') {
      // 관리자 겸 팀장도 대시보드가 아니라 내 팀이다 (흐름문구 30-5)
      await navigate(paths.teams(), { replace: true });
      forgetTeam(teamId);
    }
    return outcome;
  };

  return { canLeave: isLeader ? nextLeader !== null : team.viewerRole !== null, pending: action.pending, leave };
}

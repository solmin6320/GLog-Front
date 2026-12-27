import { useState } from 'react';
import { Navigate, Outlet } from 'react-router';
import { useIsAdmin } from '@/session';
import { paths } from '@/shared/lib/paths';
import { GuardState } from './GuardState';
import { useTeamScope } from './useTeamScope';

/**
 * TM-08 부모 (TeamScope 아래). 팀 응답의 viewerRole = LEADER만 통과, 아니면 본문 403.
 * 관리자 예외가 없다 — 개인 면제 요청은 팀장만 (흐름문구 25-2 ⑤ · S4).
 * 들어올 때 팀장이었는데 지금은 팀원이면(팀장 위임 직후) TM-05로 replace (요구사항 4-2).
 * 나갔거나 추방돼 팀원이 아니면 보내지 않는다 — 공개 팀은 팀원이 아니어도 TeamScope를 통과하므로, 나가면서 내 팀으로 가는 중에 현황판으로 되돌아간다.
 */
export function RequireTeamLeader() {
  const { team } = useTeamScope();
  const isLeader = team.viewerRole === 'LEADER';
  const [wasLeaderOnEnter] = useState(isLeader);

  if (isLeader) return <Outlet />;
  if (wasLeaderOnEnter && team.viewerRole) return <Navigate to={paths.team(team.id)} replace />;
  return <GuardState kind="forbidden" />;
}

/**
 * TM-06 부모 (TeamScope 아래). 그 팀 팀장 또는 시스템 관리자만 통과, 아니면 본문 403 (Q-18, 흐름문구 25-2 ⑤).
 * 관리자는 팀장을 넘긴 뒤에도 접근 권한을 잃지 않아 이 화면에 남는다.
 * 관리자가 아닌 팀장이 넘긴 직후에는 TM-05로 replace (요구사항 4-2). 나갔거나 추방됐으면 위와 같이 보내지 않는다.
 */
export function RequireTeamManager() {
  const { team } = useTeamScope();
  const isAdmin = useIsAdmin();
  const isLeader = team.viewerRole === 'LEADER';
  const [wasLeaderOnEnter] = useState(isLeader);

  if (isLeader || isAdmin) return <Outlet />;
  if (wasLeaderOnEnter && team.viewerRole) return <Navigate to={paths.team(team.id)} replace />;
  return <GuardState kind="forbidden" />;
}

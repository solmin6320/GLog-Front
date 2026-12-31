import { useState } from 'react';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { Link, useNavigate } from 'react-router';
import type { TeamManageQueryQuery } from '@/gql/graphql';
import { useTeamScope } from '@/guards';
import { useIsAdmin } from '@/session';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { Avatar, Button, RowItem, RowList, SectionHeader, StatusBadge, useConfirm } from '@/shared/ui';
import { TeamKickMemberMutation, TeamTransferLeadershipMutation } from '../api';
import { TEAM_COPY } from '../lib';
import m from './Manage.module.css';

type Membership = NonNullable<TeamManageQueryQuery['team']>['members'][number];
type MemberInfo = Membership['member'];

/**
 * TM-06 ④ 팀원 목록 + ⑤ 추방 + ⑥ 팀장 넘기기. 위험한 동작은 전부 확인 다이얼로그.
 * 팀장 행에는 [팀장 넘기기] [추방]이 없다(본인이 팀장이든, 팀장이 아닌 관리자가 보든).
 * asAdmin = 팀장이 아닌 관리자. 넘긴 뒤 그 자리에 남는다 (흐름문구 25-2 ⑤).
 * 확인창 본문은 관리자면(팀장이어도) 다르다 — 넘긴 뒤에도 이 화면을 쓰고 다시 바꿀 수 있다 (흐름문구 26-5 G1).
 */
export function MembersSection({
  teamId,
  members,
  viewerMemberId,
  asAdmin = false,
}: {
  teamId: string;
  members: Membership[];
  viewerMemberId: string;
  asAdmin?: boolean;
}) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const scope = useTeamScope();
  const isAdmin = useIsAdmin();
  const client = useApolloClient();

  const [kickMember] = useMutation(TeamKickMemberMutation);
  const [transferLeadership] = useMutation(TeamTransferLeadershipMutation);
  // 결과 Team.members · nextLeader가 캐시를 고쳐 목록에서 행이 바로 빠지고 [팀 나가기]의 이름도 바뀐다
  const kick = useAction((memberId: string) => kickMember({ variables: { teamId, memberId } }), { success: TEAM_COPY.kicked });
  const transfer = useAction(
    (memberId: string) =>
      transferLeadership({
        variables: { teamId, memberId },
        // 관리자는 이 화면에 남는다 — 팀원 목록을 다시 받아 팀장 표시를 옮긴다
        ...(asAdmin ? { refetchQueries: ['TeamManageQuery'], awaitRefetchQueries: true } : {}),
      }),
    {
      success: TEAM_COPY.transferred,
      // 그새 나갔거나 이용이 정지된 팀원 — 어느 쪽인지 말하지 않고 팀원 목록만 다시 받는다 (흐름문구 40-8)
      errorOverrides: { TEAM_MEMBER_NOT_FOUND: TEAM_COPY.transferUnavailable },
      onError: (e) => {
        if (e.code === 'TEAM_MEMBER_NOT_FOUND') {
          void client.refetchQueries({ include: ['TeamManageQuery'] }).catch(() => undefined);
          // 그 사람이 팀장을 이어받을 사람이었을 수 있다 (아래 [팀 나가기]의 이름)
          scope.refetch();
        }
        return false;
      },
    },
  );
  const busy = kick.pending || transfer.pending;
  // 확인창에서 확정한 행 · 동작에만 로딩 표시 (나머지는 busy로 disabled)
  const [acting, setActing] = useState<{ id: string; act: 'kick' | 'transfer' } | null>(null);
  const isActing = (id: string, act: 'kick' | 'transfer') => busy && acting?.id === id && acting.act === act;

  const onKick = async (target: MemberInfo) => {
    const ok = await confirm({
      title: `${target.nickname}님을 추방할까요?`,
      body: <Sentences items={['이 팀 초대코드로는 1년간 다시 들어올 수 없어요.']} />,
      confirmLabel: '추방',
      tone: 'danger',
    });
    if (!ok) return;
    setActing({ id: target.id, act: 'kick' });
    await kick.run(target.id);
  };

  const onTransfer = async (target: MemberInfo) => {
    const ok = await confirm({
      title: `${target.nickname}님에게 팀장을 넘길까요?`,
      // 관리자에게는(팀장이어도) "되돌릴 수 없어요"가 사실이 아니다 (흐름문구 25-2 ⑤ W5 · 26-5 G1)
      body: isAdmin ? TEAM_COPY.transferBodyAdmin : TEAM_COPY.transferBody,
      confirmLabel: '팀장 넘기기',
      tone: 'danger',
    });
    if (!ok) return;
    setActing({ id: target.id, act: 'transfer' });
    const res = await transfer.run(target.id);
    if (res === undefined) return;
    scope.refetch();
    if (asAdmin) return;
    // 팀장은 이 화면 권한을 잃는다 → 팀 정보를 다시 받고 TM-05로 (요구사항 4-2)
    navigate(paths.team(teamId), { replace: true });
  };

  const others = members.filter((x) => x.role !== 'LEADER');

  return (
    <section className={m.section} aria-labelledby="manage-members-heading">
      <SectionHeader id="manage-members-heading" title="팀원" right={`${members.length}명`} />
      <RowList ariaLabel="팀원">
        {members.map((x) => {
          const noActions = x.member.id === viewerMemberId || x.role === 'LEADER';
          return (
            <RowItem
              key={x.member.id}
              right={
                noActions ? null : (
                  <span className={m.rowActions}>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={busy}
                      loading={isActing(x.member.id, 'transfer')}
                      aria-label={`팀장 넘기기: ${x.member.nickname}`}
                      onClick={() => void onTransfer(x.member)}
                    >
                      팀장 넘기기
                    </Button>
                    <Button
                      variant="danger"
                      size="xs"
                      disabled={busy}
                      loading={isActing(x.member.id, 'kick')}
                      aria-label={`추방: ${x.member.nickname}`}
                      onClick={() => void onKick(x.member)}
                    >
                      추방
                    </Button>
                  </span>
                )
              }
            >
              <Avatar name={x.member.nickname} imageUrl={x.member.profileImageUrl} size={32} />
              <Link to={paths.profile(x.member.id)} className={m.memberName}>
                {x.member.nickname}
              </Link>
              <span className={`${m.mutedXs} ${m.memberId}`}>@{x.member.githubLogin}</span>
              <StatusBadge kind="teamRole" role={x.role} />
            </RowItem>
          );
        })}
      </RowList>
      {others.length === 0 ? (
        <p className={m.emptyNote}>
          <Sentences items={TEAM_COPY.noOthers} />
        </p>
      ) : null}
    </section>
  );
}

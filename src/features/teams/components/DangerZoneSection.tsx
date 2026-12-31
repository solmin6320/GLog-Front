import { useRef } from 'react';
import { useMutation } from '@apollo/client/react';
import { useNavigate } from 'react-router';
import { Sentences } from '@/features/Sentences';
import { useTeamScope } from '@/guards';
import { useAction } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { Button, SectionHeader, useConfirm } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { REFRESH_SESSION, TeamDeleteMutation } from '../api';
import { removeFromMyTeams, useForgetTeam } from '../hooks';
import { TEAM_COPY } from '../lib';
import { useLeaveTeam } from '../useLeaveTeam';
import m from './Manage.module.css';

/**
 * TM-06 ⑦ 팀 나가기 · 삭제 (흐름문구 30-3, 시각규격 17절). 위는 나가기, 아래는 삭제다 — 되돌릴 수 없는 일을 맨 아래에 둔다(사용자 결정 2026-12-27).
 * 나가기 상자는 팀원이 있으면 [팀 삭제]와 같은 연한 빨강, 혼자면(이어받을 사람이 없어도) 점선이다.
 * 팀을 지우는 버튼은 [팀 삭제] 하나뿐이다. 혼자이거나 이어받을 사람이 없는 팀장에게는 나가기 버튼 대신 못 나가는 까닭을 남긴다.
 * alone은 팀원 목록으로 정한다 — nextLeader null만으로는 '혼자'와 '넘길 사람이 없음'을 가르지 못한다.
 * asAdmin = 팀장이 아닌 관리자: 자진 탈퇴에는 관리자 예외가 없어 [팀 삭제]만 둔다. 제목은 열람자마다 바꾸지 않는다.
 * 지운 뒤에는 들어온 곳인 관리자 대시보드(⑧ 전체 팀)로 간다 (흐름문구 25-2 ⑤, 사용자 결정 2026-12-12 Q3 = A)
 */
export function DangerZoneSection({
  teamId,
  alone,
  asAdmin = false,
  refresh,
}: {
  teamId: string;
  alone: boolean;
  asAdmin?: boolean;
  /** 팀원 목록을 다시 받는다 — 나가기가 거절됐을 때 혼자 모양으로 바꾸려고 */
  refresh: () => Promise<unknown>;
}) {
  const { team } = useTeamScope();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const forgetTeam = useForgetTeam();
  const [deleteTeam] = useMutation(TeamDeleteMutation);
  const remove = useAction(
    () =>
      deleteTeam({
        variables: { teamId },
        refetchQueries: [REFRESH_SESSION],
        awaitRefetchQueries: true,
        update: (cache) => {
          removeFromMyTeams(cache, teamId);
          // 대시보드 전체 팀 목록이 지운 팀을 그리지 않게 — 다음에 열면 서버에서 다시 받는다
          cache.evict({ id: 'ROOT_QUERY', fieldName: 'adminTeams' });
        },
      }),
    { success: TEAM_COPY.deleted },
  );
  const leaving = useLeaveTeam(refresh);
  const busy = remove.pending || leaving.pending;
  const leaveBox = useRef<HTMLDivElement>(null);

  const onDelete = async () => {
    const ok = await confirm({
      title: '팀을 삭제할까요?',
      body: <Sentences items={['팀을 삭제하면 되돌릴 수 없어요.', '글은 남지만 팀 이름은 사라져요.']} />,
      confirmLabel: '팀 삭제',
      tone: 'danger',
    });
    if (!ok) return;
    const res = await remove.run();
    if (res === undefined) return;
    await navigate(asAdmin ? paths.admin() : paths.teams(), { replace: true });
    forgetTeam(teamId);
  };

  const onLeave = async () => {
    if ((await leaving.leave()) !== 'stay') return;
    // 누른 [팀 나가기]가 사라졌다 — 커서를 body 대신 까닭이 적힌 그 상자에 둔다
    const at = document.activeElement;
    if (!at || at === document.body || leaveBox.current?.contains(at)) leaveBox.current?.focus({ preventScroll: true });
  };

  const successor = !alone && leaving.canLeave ? team.nextLeader : null;
  return (
    <section className={m.section} aria-labelledby="manage-danger-heading">
      <SectionHeader id="manage-danger-heading" title="팀 나가기 · 삭제" />
      <div className={m.zone}>
        {asAdmin ? null : (
          <div
            ref={leaveBox}
            className={cx(m.zoneRow, successor ? m.zoneDanger : m.zoneOff)}
            role="group"
            aria-labelledby="manage-leave-title"
            tabIndex={-1}
          >
            <div className={m.zoneText}>
              <b id="manage-leave-title" className={m.zoneTitle}>
                팀 나가기
              </b>
              <p className={m.zoneBody}>
                <Sentences
                  items={
                    successor
                      ? TEAM_COPY.leaderLeaveHint(successor.nickname)
                      : alone
                        ? TEAM_COPY.leaveAlone
                        : [TEAM_COPY.leaveNoSuccessor]
                  }
                />
              </p>
            </div>
            {successor ? (
              <Button variant="danger" disabled={busy} loading={leaving.pending} onClick={() => void onLeave()}>
                팀 나가기
              </Button>
            ) : null}
          </div>
        )}
        <div className={cx(m.zoneRow, m.zoneDanger)} role="group" aria-labelledby="manage-delete-title">
          <div className={m.zoneText}>
            <b id="manage-delete-title" className={m.zoneTitle}>
              팀 삭제
            </b>
            <p className={m.zoneBody}>
              <Sentences items={TEAM_COPY.deleteWarning} />
            </p>
          </div>
          <Button variant="danger" disabled={busy} loading={remove.pending} onClick={() => void onDelete()}>
            팀 삭제
          </Button>
        </div>
      </div>
    </section>
  );
}

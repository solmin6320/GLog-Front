import { useQuery } from '@apollo/client/react';
import { useTeamScope } from '@/guards';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useViewer } from '@/session';
import { PageContainer, PageSkeleton, PageTitle, QueryBoundary, SectionHeader } from '@/shared/ui';
import { TeamManageQuery } from '../api';
import { DangerZoneSection } from '../components/DangerZoneSection';
import { InviteCodeBox } from '../components/InviteCodeBox';
import { InviteMemberSection } from '../components/InviteMemberSection';
import { MembersSection } from '../components/MembersSection';
import { RepoLinksSection } from '../components/RepoLinksSection';
import { TeamContentsSection } from '../components/TeamContentsSection';
import { TeamInfoSection } from '../components/TeamInfoSection';
import { VisibilitySection } from '../components/VisibilitySection';
import m from '../components/Manage.module.css';

/**
 * TM-06 팀 관리 (화면설계서 5-1-16, 목업 W-10). 팀장 또는 관리자 (RequireTeamManager, Q-18).
 * 순서: 초대코드 · 아이디로 초대 · 보낸 초대 · 팀원 · 팀 이름 · 설명 · 이미지 · 공개 설정 · 레포 연결 · 팀 글 관리 · 삭제 · 나가기 (ACC-TM06-02)
 * 팀장이 아닌 관리자(팀원이어도)는 레포 연결 · 팀 글 관리 · 팀 나가기가 없고 [팀 삭제]만 있다 (흐름문구 25-2 ⑤).
 */
export default function TeamManagePage() {
  const { team } = useTeamScope();
  const viewer = useViewer();
  useDocumentTitle(`팀 관리 · ${team.name}`);
  const q = useQuery(TeamManageQuery, { variables: { id: team.id } });
  // 가드가 팀장 · 관리자만 들이므로 팀장이 아니면 관리자다
  const asAdmin = team.viewerRole !== 'LEADER';

  return (
    <PageContainer width="md">
      <PageTitle title="팀 관리" sub={team.name} />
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
            {/* ① 계약 값이 있을 때만 (Q-01 기본값: 팀장 재열람 허용) */}
            {t.inviteCode ? (
              <section className={m.section} aria-labelledby="manage-code-heading">
                <SectionHeader id="manage-code-heading" title="초대코드" />
                <InviteCodeBox code={t.inviteCode} note="코드는 바뀌지 않아요. 팀원에게 이 코드를 알려 주세요." />
              </section>
            ) : null}
            <InviteMemberSection teamId={team.id} pending={t.pendingInvitations} viewerMemberId={viewer.memberId} />
            <MembersSection teamId={team.id} members={t.members} viewerMemberId={viewer.memberId} asAdmin={asAdmin} />
            <TeamInfoSection />
            <VisibilitySection />
            {/* 서버가 팀장만 받는다. 관리자에게는 묻지도 않는다 (흐름문구 49-24) */}
            {asAdmin ? null : <RepoLinksSection teamId={team.id} />}
            {/* ⑥ 팀 글 관리는 관리자 예외가 없다 — 섹션째 숨기고 대체 문장도 두지 않는다 (S4, 화면설계서 5-1-16 TM-06 ⑧) */}
            {asAdmin ? null : <TeamContentsSection teamId={team.id} />}
            <DangerZoneSection teamId={team.id} alone={t.members.length <= 1} asAdmin={asAdmin} refresh={() => q.refetch()} />
          </>
        )}
      </QueryBoundary>
    </PageContainer>
  );
}

import { useQuery } from '@apollo/client/react';
import { Link } from 'react-router';
import type { ProfileQueryQuery } from '@/gql/graphql';
import { paths } from '@/shared/lib/paths';
import { Avatar, EmptyState, Icon, SectionHeader, StatusBadge } from '@/shared/ui';
import { ProfileTeamWeeksQuery } from '../api';
import { PROFILE_COPY } from '../copy';
import s from '../profile.module.css';
import t from '../teamCards.module.css';

type Member = NonNullable<ProfileQueryQuery['member']>;
type ProfileTeam = Member['publicTeams'][number];

const TITLE_ID = 'profile-teams-title';

/** ⑦ 소속 팀 — 공개 팀마다 카드 하나, 받은 순서대로 모두 (흐름문구 47-2, 시각규격 32절 2항). 내 프로필과 남의 프로필이 같다 */
export function TeamsSection({ member }: { member: Member }) {
  return (
    <section className={s.section} aria-labelledby={TITLE_ID}>
      <SectionHeader id={TITLE_ID} title="소속 팀" />
      {member.publicTeams.length > 0 ? (
        <TeamCards memberId={member.id} teams={member.publicTeams} />
      ) : (
        <EmptyState size="sm" title={PROFILE_COPY.noPublicTeams} />
      )}
    </section>
  );
}

function TeamCards({ memberId, teams }: { memberId: string; teams: readonly ProfileTeam[] }) {
  // 아직 못 받았거나 실패하면 '이번 주 통과'만 뺀다 — 안내도 자리 표시도 없다
  const weeks = useQuery(ProfileTeamWeeksQuery, { variables: { id: memberId } }).data?.member?.publicTeamWeeks;
  return (
    <ul className={t.cards} aria-labelledby={TITLE_ID}>
      {teams.map(({ team, isLeader }) => (
        <TeamCard key={team.id} team={team} isLeader={isLeader} passCount={weeks?.find((w) => w.teamId === team.id)?.passCount ?? null} />
      ))}
    </ul>
  );
}

/** 카드 전체가 팀 현황판 링크. 읽기 이름은 팀 이름이다 */
function TeamCard({ team, isLeader, passCount }: ProfileTeam & { passCount: number | null }) {
  return (
    <li className={t.card}>
      <div className={t.head}>
        <Avatar name={team.name} imageUrl={team.imageUrl} size={44} shape="square" />
        <span className={t.name}>
          <Link to={paths.team(team.id)} className={t.link}>
            {team.name}
          </Link>
        </span>
        {/* 보는 사람이 아니라 이 프로필의 회원이 팀장일 때 */}
        {isLeader ? <StatusBadge kind="teamRole" role="LEADER" /> : null}
      </div>
      {team.description ? <p className={t.desc}>{team.description}</p> : null}
      <p className={t.meta}>
        <span>
          <Icon name="users" size={13} />
          팀원 {team.memberCount}명
        </span>
        {passCount === null ? null : (
          <span>
            이번 주 통과 <b>{passCount}명</b>
          </span>
        )}
      </p>
    </li>
  );
}

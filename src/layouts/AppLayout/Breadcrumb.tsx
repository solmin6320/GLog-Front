import { Link, useLocation } from 'react-router';
import { parseInsideProfile, paths } from '@/shared/lib/paths';
import { useProfileCrumb } from '@/shared/lib/profileCrumb';
import { Icon } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { DRAWER_GROUPS } from './drawerNav';
import { useLeafLabel } from './useLeafLabel';
import { profileUserIdOf, teamPathOf, useDrawerActive, useTeamScope } from './usePostScope';
import s from './Breadcrumb.module.css';

/**
 * 현재 위치 표시 줄: 홈 › 팀 › 내 팀 목록. 드로어의 계층 구조(대메뉴 › 소메뉴)와 같은 이름을 쓴다.
 * 홈에서는 그리지 않는다. 소메뉴를 모르는 화면(글을 불러오기 전의 글 상세 · 수정)은 대메뉴까지만 보인다.
 * 레포 보기는 폴더가 깊어도 "홈 › 프로필 › {닉네임 또는 내 프로필} › {레포}" 네 칸이다. 없는 레포면 레포 칸이 없다 (흐름문구 41-2).
 * 조직 · 조직 레포 · 프로젝트는 그 자리에 {조직}과 마지막 칸(레포 이름 · 프로젝트 제목)이 붙어 다섯 칸까지 간다. 다섯 칸이면 767 이하에서 '프로필' 칸을 숨긴다 —
 * 닉네임 칸이 그 프로필로 간다. 조직이 그 회원의 조직 목록에 없으면(고정한 레포로만 들어온 때) 조직 칸이 없다.
 * 남의 프로필은 소메뉴 없이 "홈 › 프로필 › {닉네임}", 닉네임을 모르면 "홈 › 프로필" (흐름문구 18절 M8-3).
 */
/** 팀 목록 쪽 고정 경로 (팀 id가 아님) */
const TEAM_STATIC = new Set(['new', 'join', 'invitations']);

/** 팀 하위 화면 이름 (현황판은 팀 이름만) */
const TEAM_SUB: Record<string, string> = { manage: '팀 관리', exemption: '개인 면제 요청', chat: '팀 채팅' };

/** 칸 사이 꺾쇠 — 꾸밈이라 읽지 않는다 */
function Sep({ className }: { className?: string }) {
  return (
    <li className={cx(s.sep, className)} aria-hidden="true">
      <Icon name="chevR" size={14} />
    </li>
  );
}

export function Breadcrumb() {
  const { pathname, search } = useLocation();
  const active = useDrawerActive(pathname, search);
  // /teams/:id/** 는 "팀 › {팀 이름} › {하위 화면}". 팀 이름은 TeamScope가 이미 받아 둔 캐시에서만 읽는다
  const teamPath = teamPathOf(pathname);
  const team = useTeamScope(pathname);
  // 소메뉴 아래 화면(글쓰기 · 글 상세 · 글 수정 · 공지 상세)은 마지막 칸에 화면 이름을 덧붙인다
  const leaf = useLeafLabel(pathname);
  const crumb = useProfileCrumb();
  // 알림은 전체 메뉴에 없는 화면이라 '홈 › 알림' 두 칸이다 (흐름문구 49-17)
  if (/^\/notifications\/?$/.test(pathname)) {
    return (
      <nav className={s.bar} aria-label="현재 위치">
        <ol className={s.list}>
          <li>
            <Link to="/" className={s.link}>
              <Icon name="home" size={14} />
              홈
            </Link>
          </li>
          <Sep />
          <li>
            <span className={s.here} aria-current="page">
              알림
            </span>
          </li>
        </ol>
      </nav>
    );
  }
  if (!active || active.group === 'home') return null;
  const group = DRAWER_GROUPS.find((g) => g.key === active.group);
  if (!group) return null;
  const item = group.items.find((i) => i.key === active.item);
  if (teamPath && !TEAM_STATIC.has(teamPath.id)) {
    const sub = teamPath.sub ? TEAM_SUB[teamPath.sub] : undefined;
    // 내가 속한 팀이면 "팀 › 내 팀 › {팀 이름}". 팀원이 아니면(viewerRole null) '내 팀' 없이 (흐름문구 16절 C3-2 · 45-4)
    const mine = item && team?.viewerRole ? item : null;
    return (
      <nav className={s.bar} aria-label="현재 위치">
        <ol className={s.list}>
          <li>
            <Link to="/" className={s.link}>
              <Icon name="home" size={14} />
              홈
            </Link>
          </li>
          <Sep />
          <li>
            <Link to={paths.teams()} className={s.link}>
              {group.label}
            </Link>
          </li>
          {team ? (
            <>
              {mine ? (
                <>
                  <Sep />
                  <li>
                    <Link to={mine.to} className={s.link}>
                      {mine.label}
                    </Link>
                  </li>
                </>
              ) : null}
              <Sep />
              {/* 팀 이름은 사용자 글자라 먼저 줄인다 (design-a visual 10-3절) */}
              <li className={s.fit}>
                {sub ? (
                  <Link to={paths.team(team.id)} className={s.link}>
                    {team.name}
                  </Link>
                ) : (
                  <span className={s.here} aria-current="page">
                    {team.name}
                  </span>
                )}
              </li>
              {sub ? (
                <>
                  <Sep />
                  <li>
                    <span className={s.here} aria-current="page">
                      {sub}
                    </span>
                  </li>
                </>
              ) : null}
            </>
          ) : null}
        </ol>
      </nav>
    );
  }
  const first = group.items[0];
  const groupTo = group.to ?? first?.to;
  // 글 제목 · 닉네임은 사용자 글자라 먼저 줄인다 (design-a visual 10-3절)
  const inside = parseInsideProfile(pathname);
  const fitLeaf = /^\/posts\/(?!new\/?$)[^/]+\/?$/.test(pathname) || profileUserIdOf(pathname) !== null || inside !== null;
  // 남의 프로필 아래: 홈 › 프로필 › {닉네임} › {레포}. 닉네임을 모르는 동안은 그 칸만 뺀다 (흐름문구 41-2)
  const owner = inside && !item ? crumb.nickname : null;
  const org = inside ? crumb.org : null;
  const fold = org && leaf && (item || owner) ? s.fold : undefined;
  return (
    <nav className={s.bar} aria-label="현재 위치">
      <ol className={s.list}>
        <li>
          <Link to="/" className={s.link}>
            <Icon name="home" size={14} />
            홈
          </Link>
        </li>
        <Sep className={fold} />
        <li className={fold}>
          {/* 아래 칸(소메뉴 · 화면 이름)이 있으면 대메뉴는 링크 — 굵은 칸은 마지막 하나뿐 */}
          {(item || leaf || inside) && groupTo ? (
            <Link to={groupTo} className={s.link}>
              {group.label}
            </Link>
          ) : (
            <span className={s.here} aria-current="page">
              {group.label}
            </span>
          )}
        </li>
        {item ? (
          <>
            <li className={s.sep} aria-hidden="true">
              <Icon name="chevR" size={14} />
            </li>
            <li>
              {/* 아래 화면이 있으면 소메뉴는 링크 — "지금 있는 곳"(굵게)은 마지막 칸 하나뿐 */}
              {leaf === null ? (
                <span className={s.here} aria-current="page">
                  {item.label}
                </span>
              ) : (
                <Link to={item.to} className={s.link}>
                  {item.label}
                </Link>
              )}
            </li>
          </>
        ) : null}
        {inside && owner ? (
          <>
            <Sep />
            {/* 폭을 막고, 남는 폭은 레포 이름(.fit)이 쓴다 (시각규격 28절 2항) */}
            <li className={s.nick}>
              <Link to={paths.profile(inside.userId)} className={s.link}>
                {owner}
              </Link>
            </li>
          </>
        ) : null}
        {inside && org ? (
          <>
            <Sep />
            {/* 없는 레포 · 프로젝트이거나 아직 모르면 뒤 칸이 없어 조직이 마지막(굵은) 칸이 된다 */}
            <li className={leaf ? s.org : undefined}>
              {leaf ? (
                <Link to={paths.profileOrg(inside.userId, org)} className={s.link}>
                  {org}
                </Link>
              ) : (
                <span className={s.here} aria-current="page">
                  {org}
                </span>
              )}
            </li>
          </>
        ) : null}
        {leaf ? (
          <>
            <Sep />
            <li className={fitLeaf ? s.fit : undefined}>
              <span className={s.here} aria-current="page">
                {leaf}
              </span>
            </li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

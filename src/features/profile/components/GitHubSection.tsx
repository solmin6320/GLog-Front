import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@apollo/client/react';
import { Link } from 'react-router';
import type { ProfileQueryQuery } from '@/gql/graphql';
import { useClock } from '@/session';
import { asOfLabel } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { Avatar, Card, EmptyState, ExternalLinkButton, Icon, InfoBox, LoadMore, Pill, SectionHeader, Skeleton, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { ProfileGitHubQuery } from '../api';
import { PROFILE_COPY } from '../copy';
import { dateLabel, dotColor, FIRST_SHOWN, githubTarget, moreProjectsUrl, moreRepositoriesUrl, pinnedName, pinnedTarget, type GitHub, type GitHubRepo, type Target } from '../github';
import g from '../github.module.css';
import s from '../profile.module.css';
import { ReloginButton } from './ProfileSections';

type Member = NonNullable<ProfileQueryQuery['member']>;

const TITLE_ID = 'profile-github-title';
const NOTICE_ID = 'profile-github-notice';
const count = (n: number) => n.toLocaleString('ko-KR');

/**
 * 맨 아래 GitHub 구역 — 고정한 레포 · 전체 레포 · 조직 · 프로젝트 (흐름문구 38절 · 41-3, 시각규격 25절).
 * 내 프로필과 남의 프로필이 같다. 다른 것은 조직 빈 상태의 도움말과 아이디가 바뀐 때의 안내뿐이다.
 * 조회가 프로필과 따로라 이 구역만 실패할 수 있다 — 서버가 NOT_LOADED라고 한 때와 같은 말을 한다(회원이 할 일이 같다).
 */
export function GitHubSection({ member, isOwn }: { member: Member; isOwn: boolean }) {
  const clock = useClock();
  const q = useQuery(ProfileGitHubQuery, { variables: { id: member.id } });
  // 다시 받기가 실패해도 보이던 목록을 지우지 않는다 (38-4 '이전 목록 · 이전 기준 시각 그대로')
  const github = (q.data ?? q.previousData)?.member?.github;

  // 이전 목록 없이 아이디만 바뀐 때(fetchedAt null)와 못 불러온 때는 그릴 목록도 기준 시각도 없다
  const mismatch = github?.status === 'IDENTITY_MISMATCH';
  const listed = github && github.status !== 'NOT_LOADED' && !(mismatch && !github.fetchedAt) ? github : null;

  let body: ReactNode;
  if (!github && q.loading) {
    body = (
      <div role="status" aria-busy="true">
        <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
        <Card className={g.skeleton} aria-hidden="true">
          <Skeleton height="100%" />
        </Card>
      </div>
    );
  } else if (mismatch && isOwn) {
    body = (
      <>
        {/* 잔디도 불일치면 [다시 로그인]은 잔디 안내에만 둔다 — 한 화면에 같은 버튼 둘을 두지 않는다 */}
        <Notice tone="warn" spaced={!!listed} action={member.grassCalendar.status === 'IDENTITY_MISMATCH' ? undefined : <ReloginButton />}>
          {PROFILE_COPY.githubIdentity}
        </Notice>
        {listed ? <OldLists github={listed} member={member} isOwn /> : null}
      </>
    );
  } else if (mismatch && listed) {
    body = (
      <>
        <Notice tone="mute" spaced>
          {PROFILE_COPY.githubStale}
        </Notice>
        <OldLists github={listed} member={member} isOwn={false} />
      </>
    );
  } else if (listed) {
    body = <Lists github={listed} member={member} isOwn={isOwn} linked />;
  } else {
    body = (
      <Card>
        {/* 남의 아이디가 바뀐 때는 그 회원이 다시 로그인해야 풀린다 — '잠시 뒤에'가 맞지 않아 제목만 */}
        <EmptyState title={PROFILE_COPY.githubFailed} body={mismatch ? undefined : PROFILE_COPY.githubFailedBody} />
      </Card>
    );
  }

  return (
    <section className={s.section} aria-labelledby={TITLE_ID}>
      <SectionHeader id={TITLE_ID} title={PROFILE_COPY.github} right={asOfLabel(listed?.fetchedAt, clock.now) ?? undefined} />
      {body}
    </section>
  );
}

function Notice({ tone, action, spaced, children }: { tone: 'warn' | 'mute'; action?: ReactNode; spaced: boolean; children: string }) {
  return (
    <div className={spaced ? g.notice : undefined}>
      <InfoBox tone={tone} icon={tone === 'warn' ? 'alert' : 'info'} role={tone === 'warn' ? 'status' : undefined} action={action}>
        <span id={NOTICE_ID}>{children}</span>
      </InfoBox>
    </div>
  );
}

type ListsProps = { github: GitHub; member: Member; isOwn: boolean };

/** 아이디가 바뀌기 전의 목록 — 흐리게, 링크 없이. 이전 아이디의 주소가 지금은 남의 것일 수 있다 (38-4) */
function OldLists(props: ListsProps) {
  return (
    <div className={g.old} role="group" aria-labelledby={TITLE_ID} aria-describedby={NOTICE_ID}>
      <Lists {...props} linked={false} />
    </div>
  );
}

function Lists({ github, member, isOwn, linked }: ListsProps & { linked: boolean }) {
  const clock = useClock();
  const { repositories, pinnedRepositories: pinned, organizations, projects } = github;
  const target = (t: Target) => (linked ? t : null);
  return (
    <>
      {pinned.length > 0 ? (
        <Sub id="profile-github-pinned" title={PROFILE_COPY.pinned}>
          <ul className={g.pins} aria-labelledby="profile-github-pinned">
            {pinned.map((r) => {
              const to = target(pinnedTarget(r, member, repositories));
              return (
                <li key={r.nameWithOwner} className={cx(g.pin, to && g.pinLift)}>
                  <Item name={pinnedName(r, member.githubLogin)} to={to} mark={r.isFork ? PROFILE_COPY.fork : null} linked={linked} desc={r.description} />
                  <RepoMeta repo={r} />
                </li>
              );
            })}
          </ul>
        </Sub>
      ) : null}

      <Sub id="profile-github-repos" title={PROFILE_COPY.repositories} right={github.repositoryCount == null ? null : `${count(github.repositoryCount)}개`}>
        <Rows
          labelledBy="profile-github-repos"
          items={repositories}
          keyOf={(r) => r.nameWithOwner}
          targetOf={(r) => target({ to: paths.profileRepo(member.id, r.name) })}
          moreUrl={linked ? moreRepositoriesUrl(github, member.githubLogin) : null}
          empty={<EmptyState size="sm" title={PROFILE_COPY.noRepositories} />}
        >
          {(r, to) => (
            <>
              <Item name={r.name} to={to} mark={r.isFork ? PROFILE_COPY.fork : null} linked={linked} desc={r.description} />
              <RepoMeta repo={r} date={r.pushedAt ? `${dateLabel(r.pushedAt, clock.now)} 푸시` : null} />
            </>
          )}
        </Rows>
      </Sub>

      {github.organizationsStatus === 'NO_PERMISSION' ? null : (
        <Sub id="profile-github-orgs" title={PROFILE_COPY.organizations}>
          {github.organizationsStatus !== 'OK' ? (
            <EmptyState size="sm" title={PROFILE_COPY.organizationsFailed} />
          ) : organizations.length === 0 ? (
            <EmptyState size="sm" title={PROFILE_COPY.noOrganizations} body={isOwn ? PROFILE_COPY.organizationsHint : undefined} />
          ) : (
            <Card padding={18} className={g.orgCard}>
              <ul className={g.orgs} aria-labelledby="profile-github-orgs">
                {organizations.map((o) => (
                  <li key={o.login}>
                    <Organization org={o} to={target(githubTarget(o.url))} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Sub>
      )}

      {github.projectsStatus === 'NO_PERMISSION' ? null : (
        <Sub id="profile-github-projects" title={PROFILE_COPY.projects} right={github.projectCount == null ? null : `${count(github.projectCount)}개`}>
          {github.projectsStatus !== 'OK' ? (
            <EmptyState size="sm" title={PROFILE_COPY.projectsFailed} />
          ) : (
            <Rows
              labelledBy="profile-github-projects"
              items={projects}
              keyOf={(p) => p.url}
              targetOf={(p) => target(githubTarget(p.url))}
              moreUrl={linked ? moreProjectsUrl(github, member.githubLogin) : null}
              empty={<EmptyState size="sm" title={PROFILE_COPY.noProjects} />}
            >
              {(p, to) => (
                <>
                  <Item name={p.title} to={to} mark={p.closed ? PROFILE_COPY.closed : null} linked={linked} desc={p.shortDescription} />
                  <p className={g.meta}>
                    <span>{`${dateLabel(p.updatedAt, clock.now)} 수정`}</span>
                  </p>
                </>
              )}
            </Rows>
          )}
        </Sub>
      )}
    </>
  );
}

function Sub({ id, title, right, children }: { id: string; title: string; right?: string | null; children: ReactNode }) {
  return (
    <div className={g.sub}>
      <SectionHeader as="h3" id={id} title={title} right={right ?? undefined} />
      {children}
    </div>
  );
}

/** 전체 레포 · 프로젝트 — 처음 6줄, [더 보기]로 받은 것 모두 (38-6). 서버를 다시 부르지 않는다 */
function Rows<T>({
  labelledBy,
  items,
  keyOf,
  targetOf,
  moreUrl,
  empty,
  children,
}: {
  labelledBy: string;
  items: readonly T[];
  keyOf: (item: T) => string;
  targetOf: (item: T) => Target;
  moreUrl: string | null;
  empty: ReactNode;
  children: (item: T, to: Target) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  // 누른 [더 보기]가 사라지므로 커서를 새로 펼친 첫 줄로 옮긴다. 링크가 없는 줄이면 줄 자체로
  useEffect(() => {
    if (!expanded) return;
    const row = listRef.current?.children[FIRST_SHOWN];
    (row?.querySelector('a') ?? (row as HTMLElement | undefined))?.focus();
  }, [expanded]);

  if (items.length === 0) return <>{empty}</>;
  const hasMore = !expanded && items.length > FIRST_SHOWN;
  return (
    <>
      <ul ref={listRef} className={g.list} aria-labelledby={labelledBy}>
        {(hasMore ? items.slice(0, FIRST_SHOWN) : items).map((item) => {
          const to = targetOf(item);
          return (
            <li key={keyOf(item)} className={cx(g.row, to && g.rowLift)} tabIndex={to ? undefined : -1}>
              {children(item, to)}
            </li>
          );
        })}
      </ul>
      <LoadMore hasMore={hasMore} loading={false} onLoadMore={() => setExpanded(true)} endText={null} />
      {moreUrl ? (
        <div className={cx(g.more, hasMore && g.moreAfterLoad)}>
          <ExternalLinkButton href={moreUrl} variant="outline" size="xs">
            {PROFILE_COPY.moreOnGithub}
          </ExternalLinkButton>
        </div>
      ) : null}
    </>
  );
}

/** 이름(링크) · '포크' · '닫힘' 표시 · 설명. 링크 이름은 이름뿐이고 누름 영역만 카드 · 줄 전체다 (38-5) */
function Item({ name, to, mark, linked, desc }: { name: string; to: Target; mark: string | null; linked: boolean; desc: string | null | undefined }) {
  return (
    <>
      <div className={g.nameLine}>
        {!to ? (
          <span className={g.name}>{name}</span>
        ) : 'to' in to ? (
          <Link to={to.to} className={cx(g.name, g.link)}>
            {name}
          </Link>
        ) : (
          <a href={to.href} target="_blank" rel="noopener noreferrer" className={cx(g.name, g.link)}>
            {name}
            <NewTab />
          </a>
        )}
        {mark ? <Pill tone={linked ? 'mute' : 'line'}>{mark}</Pill> : null}
      </div>
      {/* 평문 그대로 — HTML · 마크다운 · 주소로 해석하지 않는다 */}
      {desc ? <p className={g.desc}>{desc}</p> : null}
    </>
  );
}

function NewTab() {
  return (
    <>
      <Icon name="ext" size={12} />
      <VisuallyHidden>, 새 탭에서 열려요</VisuallyHidden>
    </>
  );
}

/** 언어 · 별 · 포크 · 날짜. 없는 칸 · 0은 빼고, 하나도 없으면 줄째 없다 (38-3) */
function RepoMeta({ repo, date }: { repo: GitHubRepo; date?: string | null }) {
  const { primaryLanguage: language, stargazerCount: stars, forkCount: forks } = repo;
  if (!language && !stars && !forks && !date) return null;
  const color = dotColor(repo.languageColor);
  return (
    <p className={g.meta}>
      {language ? (
        <span>
          {color ? <i className={g.dot} style={{ background: color }} aria-hidden="true" /> : null}
          {language}
        </span>
      ) : null}
      {stars ? <Stat icon="star" label="별" value={stars} /> : null}
      {forks ? <Stat icon="fork" label="포크" value={forks} /> : null}
      {date ? <span>{date}</span> : null}
    </p>
  );
}

function Stat({ icon, label, value }: { icon: 'star' | 'fork'; label: string; value: number }) {
  return (
    <span>
      <Icon name={icon} size={13} />
      <span aria-hidden="true">{count(value)}</span>
      <VisuallyHidden>{`${label} ${count(value)}개`}</VisuallyHidden>
    </span>
  );
}

function Organization({ org, to }: { org: GitHub['organizations'][number]; to: Target }) {
  const inner = (
    <>
      <span className={g.orgPic}>
        <Avatar name={org.login} imageUrl={org.avatarUrl} size={20} shape="square" />
      </span>
      <span className={g.login}>{org.login}</span>
    </>
  );
  return to && 'href' in to ? (
    <a href={to.href} target="_blank" rel="noopener noreferrer" className={cx(g.org, g.orgLift)}>
      {inner}
      <NewTab />
    </a>
  ) : (
    <span className={g.org}>{inner}</span>
  );
}

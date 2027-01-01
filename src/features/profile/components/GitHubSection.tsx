import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useApolloClient, useQuery } from '@apollo/client/react';
import { Link } from 'react-router';
import { MSG } from '@/domain/messages';
import type { ProfileQueryQuery } from '@/gql/graphql';
import { useArrival } from '@/features/repoView/lib/useArrival';
import { useClock } from '@/session';
import { useRecheck } from '@/shared/api';
import { asOfLabel } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { Avatar, Card, EmptyState, InfoBox, SectionHeader, Skeleton, UpdateNotice, useToast, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { ProfileGitHubQuery } from '../api';
import { PROFILE_COPY } from '../copy';
import { dateLabel, moreProjectsUrl, moreRepositoriesUrl, pinnedName, pinnedTarget, projectTarget, type GitHub, type Target } from '../github';
import { hasLists, onArrival } from '../githubUpdate';
import g from '../github.module.css';
import s from '../profile.module.css';
import { Item, RepoMeta, Rows } from './GitHubRows';
import { ReloginButton } from './ProfileSections';

type Member = NonNullable<ProfileQueryQuery['member']>;

const TITLE_ID = 'profile-github-title';
const NOTICE_ID = 'profile-github-notice';
const count = (n: number) => n.toLocaleString('ko-KR');

/**
 * 맨 아래 GitHub 구역 — 고정한 레포 · 전체 레포 · 조직 · 프로젝트 (흐름문구 38절 · 41-3, 시각규격 25절).
 * 내 프로필과 남의 프로필이 같다. 다른 것은 조직 빈 상태의 도움말과 아이디가 바뀐 때의 안내뿐이다.
 * 서버가 뒤에서 새로 받는 중이면(refreshing) 이 조회만 다시 묻는다. 새 값은 대부분 바로 바꾸고, 구역을 보는 중에
 * 줄이나 차례가 바뀌면 새 내용 안내를 띄워 누를 때까지 둔다 (38-18 ①).
 * 조회가 프로필과 따로라 이 구역만 실패할 수 있다 — 서버가 NOT_LOADED라고 한 때와 같은 말을 한다(회원이 할 일이 같다).
 */
export function GitHubSection({ member, isOwn }: { member: Member; isOwn: boolean }) {
  const clock = useClock();
  // 줄을 눌러 들어갔다가 뒤로 오면 커서를 그 줄로 돌려놓는다
  const box = useRef<HTMLElement>(null);
  const remember = useArrival(box);
  const title = useRef<HTMLHeadingElement>(null);
  const client = useApolloClient();
  const toast = useToast();
  const q = useQuery(ProfileGitHubQuery, { variables: { id: member.id } });
  // 다시 받기가 실패해도 보이던 목록을 지우지 않는다 (38-4 '이전 목록 · 이전 기준 시각 그대로')
  const latest = (q.data ?? q.previousData)?.member?.github ?? null;
  const { done } = useRecheck({
    // 받는 동안은 쉬고, 받은 답이 true면 새로 센다 — 잔디 [새로고침] 뒤에도 잇는다
    refreshing: !q.loading && latest?.refreshing === true,
    // 캐시에만 쓴다. 화면의 loading · error가 바뀌지 않아 뼈대나 오류로 돌아가지 않는다
    ask: async () => {
      const { data } = await client.query({ query: ProfileGitHubQuery, variables: { id: member.id }, fetchPolicy: 'network-only' });
      return data?.member?.github.refreshing ?? false;
    },
  });

  const visible = useVisible(box);
  const [github, setGithub] = useState(latest);
  const arrival = onArrival(github, latest, visible);
  if (arrival === 'swap') setGithub(latest);
  const update = () => {
    setGithub(latest);
    toast.success(MSG.updated);
    // 누른 버튼이 없어진다. 펼친 목록과 스크롤은 그대로다
    title.current?.focus({ preventScroll: true });
  };

  const mismatch = github?.status === 'IDENTITY_MISMATCH';
  const listed = github && hasLists(github) ? github : null;

  let body: ReactNode;
  if (!github ? q.loading : github.status === 'NOT_LOADED' && github.refreshing && (q.loading || !done)) {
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
    <section ref={box} className={s.section} aria-labelledby={TITLE_ID} onClickCapture={(e) => remember(e.target)}>
      <SectionHeader id={TITLE_ID} titleRef={title} title={PROFILE_COPY.github} right={asOfLabel(listed?.fetchedAt, clock.now) ?? undefined} />
      <UpdateNotice shown={arrival === 'notice'} onUpdate={update} />
      {body}
    </section>
  );
}

/** 구역이 지금 화면에 조금이라도 보이는가 */
function useVisible(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => setVisible(entries.at(-1)!.isIntersecting));
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [ref]);
  return visible;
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
                    <Organization org={o} to={target({ to: paths.profileOrg(member.id, o.login) })} />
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
              targetOf={(p) => target(projectTarget(p, member.id))}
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

function Organization({ org, to }: { org: GitHub['organizations'][number]; to: Target }) {
  const inner = (
    <>
      <span className={g.orgPic}>
        <Avatar name={org.login} imageUrl={org.avatarUrl} size={20} shape="square" />
      </span>
      <span className={g.login}>{org.login}</span>
    </>
  );
  return to && 'to' in to ? (
    <Link to={to.to} className={cx(g.org, g.orgLift)}>
      {inner}
    </Link>
  ) : (
    <span className={g.org}>{inner}</span>
  );
}

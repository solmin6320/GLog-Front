import { useLocation } from 'react-router';
import { dateLabel } from '@/features/profile/github';
import { Item, MoreOnGithub, RepoMeta, Rows } from '@/features/profile/components/GitHubRows';
import g from '@/features/profile/github.module.css';
import { Failure } from '@/features/repoView/components/Failure';
import { NotFound } from '@/features/repoView/components/FullStates';
import { Busy } from '@/features/repoView/components/Skeletons';
import { type GithubState, useGithub } from '@/features/repoView/lib/useGithub';
import { originText } from '@/features/repoView/copy';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock } from '@/session';
import { type GithubError, type GithubProject, type GithubRepository, isOwnerName, organization, organizationProjects, organizationRepositories } from '@/shared/api/github';
import { parseInsideProfile, paths } from '@/shared/lib/paths';
import { CrumbLeaf } from '@/shared/lib/profileCrumb';
import { Avatar, EmptyState, FullState, SectionHeader } from '@/shared/ui';
import { Gate, OwnIdRedirect } from '../components/Gate';
import { Head, OrgSkeleton, RowsSkeleton } from '../components/Parts';
import { ORG_COPY } from '../copy';
import { type Organization, organizationAccess } from '../lib/access';
import s from '../orgView.module.css';

/** PR-04 조직 보기 (기능명세서 8장 '사이트 안 조직 · 프로젝트 보기') — `/profile/:userId/orgs/:login` */
export default function OrgPage() {
  const at = parseInsideProfile(useLocation().pathname);
  const login = at?.name ?? '';
  useDocumentTitle(login || null);
  if (at?.view !== 'org') return <FullState kind="notFound" />;
  if (at.userId === 'me') return <OwnIdRedirect />;
  return (
    <Gate
      key={`${at.userId}/${login}`}
      what="org"
      place={at}
      valid={isOwnerName(login)}
      crumb={{ org: null, leaf: login }}
      access={(github) => organizationAccess(github, login)}
      skeleton={<OrgSkeleton />}
    >
      {(org) => <OrgContent key={org.login} org={org} userId={at.userId} />}
    </Gate>
  );
}

const count = (n: number) => `${n.toLocaleString('ko-KR')}개`;
const isGone = (x: GithubState<unknown>) => x.status === 'error' && x.error.kind === 'notFound';

function OrgContent({ org, userId }: { org: Organization; userId: string }) {
  const { login } = org;
  const info = useGithub(organization(login));
  const repos = useGithub(organizationRepositories(login));
  const projects = useGithub(organizationProjects(login));
  // 이름이 바뀌었거나 없어진 조직
  if (isGone(info) || isGone(repos)) return <NotFound what="org" />;

  const about = info.status === 'ok' ? info.data : null;
  const name = about?.name && about.name.toLowerCase() !== login.toLowerCase() ? about.name : null;
  const href = `https://github.com/${login}`;
  // 이름 · 설명 · 레포 수를 못 받은 것은 따로 말하지 않고, 다시 시도할 때 함께 부른다
  const retry = (...states: GithubState<unknown>[]) => () => {
    for (const x of [info, ...states]) if (x.status === 'error') x.retry();
  };
  return (
    <>
      <CrumbLeaf name={login} />
      <Head
        title={login}
        mark={<Avatar name={login} imageUrl={org.avatarUrl} size={56} shape="square" />}
        desc={[name, about?.description].filter(Boolean).join(' · ') || null}
        origin={<span>{originText(login)}</span>}
        href={href}
      />
      {repos.status === 'error' && projects.status === 'error' && repos.error.kind === projects.error.kind ? (
        <Failure error={laterOf(repos.error, projects.error)} href={href} onRetry={retry(repos, projects)} />
      ) : (
        <>
          <Repositories state={repos} waiting={projects.status === 'loading'} total={about?.repositoryCount ?? null} login={login} userId={userId} onRetry={retry(repos)} />
          <section className={s.section}>
            <Projects state={projects} waiting={repos.status === 'loading'} login={login} userId={userId} onRetry={retry(projects)} />
          </section>
        </>
      )}
    </>
  );
}

/** 두 구역이 함께 한도에 걸리면 늦게 풀리는 쪽 — 적힌 시각이 되면 둘 다 받을 수 있다 */
const laterOf = (a: GithubError, b: GithubError) => ((a.resumeAt ?? 0) >= (b.resumeAt ?? 0) ? a : b);

type SectionProps<T> = {
  state: GithubState<T>;
  /** 다른 구역을 기다리는 중 — 그동안은 실패를 말하지 않는다. 둘 다 실패하면 안내가 하나로 합쳐진다 */
  waiting: boolean;
  login: string;
  userId: string;
  onRetry: () => void;
};

function Repositories({ state, waiting, total, login, userId, onRetry }: SectionProps<{ repositories: GithubRepository[]; hasMore: boolean }> & { total: number | null }) {
  const clock = useClock();
  const href = `https://github.com/orgs/${login}/repositories`;
  let body;
  if (state.status === 'ok') {
    const { repositories, hasMore } = state.data;
    const more = hasMore || (total ?? 0) > repositories.length ? href : null;
    body = (
      <Rows
        labelledBy="org-repositories"
        items={repositories}
        keyOf={(r) => r.nameWithOwner}
        targetOf={(r) => ({ to: paths.profileRepo({ userId, org: login }, r.name) })}
        moreUrl={more}
        empty={
          <>
            <EmptyState size="sm" title={ORG_COPY.noRepositories} />
            {more ? <MoreOnGithub href={more} /> : null}
          </>
        }
      >
        {(r, to) => (
          <>
            <Item name={r.name} to={to} mark={r.isFork ? '포크' : null} linked desc={r.description} />
            {/* 언어 색은 GitHub 공개 API가 주지 않는다 */}
            <RepoMeta
              repo={{ primaryLanguage: r.language, languageColor: null, stargazerCount: r.stars, forkCount: r.forks }}
              date={r.pushedAt ? `${dateLabel(r.pushedAt, clock.now)} 푸시` : null}
            />
          </>
        )}
      </Rows>
    );
  } else if (state.status === 'error' && !waiting) {
    body = <Failure error={state.error} href={href} onRetry={onRetry} />;
  } else {
    body = (
      <Busy>
        <RowsSkeleton count={6} desc />
      </Busy>
    );
  }
  return (
    <section>
      <SectionHeader id="org-repositories" title={ORG_COPY.repositories} right={total === null ? undefined : count(total)} />
      {body}
    </section>
  );
}

function Projects({ state, waiting, login, userId, onRetry }: SectionProps<{ projects: GithubProject[]; hasMore: boolean }>) {
  const clock = useClock();
  const href = `https://github.com/orgs/${login}/projects`;
  let body;
  if (state.status === 'ok') {
    body = (
      <Rows
        labelledBy="org-projects"
        items={state.data.projects}
        keyOf={(p) => String(p.number)}
        targetOf={(p) => ({ to: paths.profileProject({ userId, org: login }, p.number) })}
        moreUrl={href}
        empty={
          <>
            <EmptyState size="sm" title={ORG_COPY.noProjects} />
            <MoreOnGithub href={href} />
          </>
        }
      >
        {(p, to) => (
          <>
            <Item name={p.title} to={to} mark={null} linked desc={p.shortDescription} />
            {p.updatedAt ? (
              <p className={g.meta}>
                <span>{`${dateLabel(p.updatedAt, clock.now)} 수정`}</span>
              </p>
            ) : null}
          </>
        )}
      </Rows>
    );
  } else if (state.status === 'error' && !waiting) {
    body = <Failure error={state.error} href={href} onRetry={onRetry} />;
  } else {
    // 읽는 글자는 레포 구역의 뼈대가 한 번만 낸다
    body = waiting ? (
      <RowsSkeleton count={2} desc={false} />
    ) : (
      <Busy>
        <RowsSkeleton count={2} desc={false} />
      </Busy>
    );
  }
  // 다 받았을 때만 수를 적는다
  const right = state.status !== 'ok' ? undefined : state.data.hasMore ? ORG_COPY.open : `${ORG_COPY.open} ${count(state.data.projects.length)}`;
  return (
    <>
      <SectionHeader id="org-projects" title={ORG_COPY.projects} right={right} />
      {body}
    </>
  );
}

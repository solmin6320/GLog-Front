import { useQuery } from '@apollo/client/react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useProfilePath } from '@/features/posts/useProfilePath';
import { RepoMeta } from '@/features/profile/components/GitHubRows';
import { dateLabel, dotColor } from '@/features/profile/github';
import type { RepoInfoQueryQuery } from '@/gql/graphql';
import { useClock } from '@/session';
import { canCallUnasked, type GithubContributors, type GithubDeployments, type GithubDeploymentState, type GithubLanguages, type GithubReleases } from '@/shared/api/github';
import { asOfLabel } from '@/shared/lib/format';
import { useMedia } from '@/shared/lib/useMedia';
import { Avatar, Button, ExternalLinkButton, Icon, type IconName, Pill, SectionHeader, Skeleton, VisuallyHidden } from '@/shared/ui';
import { RepoContributorMembersQuery } from '../api';
import { infoResumeText, moreCount, pushedText, REPO_COPY } from '../copy';
import { languageShares, releaseHref, siteOf } from '../lib/info';
import { markOf, setMark } from '../lib/marks';
import { resumeLabel, usePassed } from '../lib/resume';
import { type InfoPart, useInfoParts } from '../lib/useInfoParts';
import { useLatch } from '../lib/useLatch';
import s from '../info.module.css';

/** 오른쪽 칸을 둘 만큼 넓다. 그 아래는 접힌 한 줄이다 */
const BESIDE = '(min-width: 1024px)';
const TOPICS_SHOWN = 8;
/** 회원 찾기가 한 번에 받는 수이기도 하다 */
const PEOPLE_SHOWN = 6;
const REST: readonly InfoPart[] = ['languages', 'contributors', 'releases', 'deployments'];
const NAMES: Record<InfoPart, string> = {
  repo: REPO_COPY.info,
  languages: REPO_COPY.languages,
  contributors: REPO_COPY.contributors,
  releases: REPO_COPY.releases,
  deployments: REPO_COPY.deployments,
};

/** undefined: 아직 안 왔다 · null: 없다(조직 레포 · 서버가 아직 못 받음 · 조회 실패) */
type ServerInfo = RepoInfoQueryQuery['repositoryInfo'] | undefined;

/** 오른쪽 칸 + 파일 · README. 읽는 차례는 레포 정보가 먼저다 */
export const WithInfo = ({ info, children }: { info: ReactNode; children: ReactNode }) => (
  <div className={s.cols}>
    {info}
    <div className={s.main}>{children}</div>
  </div>
);

/**
 * 레포 정보 칸 (PR-03 첫 화면, 흐름문구 41-20 · 시각규격 28-1). 여기서 실패한 것은 이 칸 안에서만 말한다.
 * server가 있으면 그 값을 쓰고 기여자만 GitHub에서 받는다. null이면 모두 GitHub에서 받되,
 * 레포 정보 한 번 말고는 [정보 더 보기]를 누를 때 받는다 — 로그인 없이는 한 시간에 60번뿐이다.
 * 열 때 갱신으로 server가 나중에 바뀌거나 생길 수 있다(41-21 ②). 바로 바꾸고, 서버가 못 받은 것은 GitHub에서 받은 것을 둔다.
 * ready: 파일과 README를 다 받았다. 그 전에는 저절로 부르지 않는다
 */
export function RepoInfo({ nameWithOwner, server, ready }: { nameWithOwner: string; server: ServerInfo; ready: boolean }) {
  const { now } = useClock();
  const beside = useMedia(BESIDE);
  const mark = `${useLocation().key}#info`;
  const [opened, setOpened] = useState(() => markOf(mark).expanded === true);
  const open = beside || opened;
  const id = useId();

  const [more, setMore] = useState(false);
  const [refill, setRefill] = useState(false);
  const may = ready && canCallUnasked();
  /** 저절로 부른다: 서버 값이 없으면 레포 정보를, 있으면 칸이 펼쳐졌을 때 기여자를 */
  const repoUnasked = useLatch(may && server === null);
  const peopleUnasked = useLatch(may && !!server && open);
  const unasked = server ? peopleUnasked : repoUnasked;
  /** 서버가 못 받은 것. [다시 시도]를 누르면 GitHub에서 받는다 */
  const serverMissed = server ? REST.filter((p) => p !== 'contributors' && server[p as 'languages' | 'releases' | 'deployments'] === null) : [];
  const viaGithub = server === null;
  const wanted: InfoPart[] = server
    ? [...(unasked || more ? (['contributors'] as const) : []), ...(refill ? serverMissed : [])]
    : viaGithub
      ? [...(unasked || more ? (['repo'] as const) : []), ...(more ? REST : [])]
      : [];
  const github = useInfoParts(nameWithOwner, wanted);

  const top = server
    ? { homepageUrl: server.homepageUrl, topics: server.topics, stars: server.stargazerCount, forks: server.forkCount, pushedAt: server.pushedAt }
    : github.repo;
  const languages = server?.languages ?? github.languages;
  const releases = server?.releases ?? github.releases;
  const deployments = server?.deployments ?? github.deployments;
  const people = github.contributors;

  const [pressed, setPressed] = useState<'more' | 'retry' | null>(null);
  const working = github.settled ? null : pressed;
  const failed = wanted.filter((p) => github.errors[p]).concat(refill ? [] : serverMissed.filter((p) => !github[p]));
  const limited = failed.filter((p) => github.errors[p]?.kind === 'limit' && github.errors[p].resumeAt !== null);
  const resumeAt = limited.length ? Math.max(...limited.map((p) => github.errors[p]!.resumeAt!)) : null;
  const passed = usePassed(resumeAt);
  /** 글은 늘 한 줄이다. 다른 실패가 섞이면 한도를 말하지 않는다 */
  const onlyLimited = failed.length > 0 && limited.length === failed.length;
  // 401은 다시 눌러도 같다
  const canRetry = onlyLimited ? passed : failed.some((p) => github.errors[p]?.kind !== 'blocked');
  const allFailed = !top && (failed.includes('repo') || working === 'retry');
  const held = ready && !unasked;
  const askMore = !more && (server ? held && !people : viaGithub && !allFailed && (top ? REST.some((p) => !github[p]) : held));
  const waitingTop = !top && !allFailed && !askMore && working !== 'more';

  // 누른 버튼이 사라지면 커서를 새로 나온 첫 구역으로 옮긴다
  const box = useRef<HTMLElement>(null);
  const asked = useRef<readonly InfoPart[] | null>(null);
  const { settled } = github;
  useEffect(() => {
    if (!settled || !asked.current) return;
    const parts = asked.current;
    asked.current = null;
    if (document.activeElement !== document.body) return;
    const find = (selector: string) => box.current?.querySelector<HTMLElement>(selector);
    const target = REST.filter((p) => parts.includes(p)).map((p) => find(`[data-info="${p}"]`)).find(Boolean);
    if (target) target.focus({ preventScroll: true });
    else focusTitle(box.current);
  }, [settled]);

  // 새 값이 와서 커서가 있던 것이 없어졌으면 칸의 제목으로 (41-21 ⑦)
  const hadFocus = useRef(false);
  useEffect(() => {
    if (hadFocus.current && !asked.current && document.activeElement === document.body) focusTitle(box.current);
  }, [server]);

  const press = (by: 'more' | 'retry', parts: readonly InfoPart[]) => {
    asked.current = parts;
    setPressed(by);
    if (by === 'more') setMore(true);
    else {
      setRefill(true);
      github.retry(parts);
    }
  };
  const note = onlyLimited
    ? infoResumeText(allFailed ? NAMES.repo : limited.length === 1 ? NAMES[limited[0]!] : REPO_COPY.infoRest, resumeLabel(resumeAt!))
    : failed.length || working === 'retry'
      ? allFailed
        ? REPO_COPY.infoFailed
        : REPO_COPY.infoPartFailed
      : null;

  const asOf = server ? asOfLabel(server.fetchedAt, now) : null;
  const language = languages?.items[0]?.name ?? github.repo?.language;
  const summary = top
    ? [
        language,
        top.stars ? `별 ${top.stars.toLocaleString('ko-KR')}` : null,
        top.forks ? `포크 ${top.forks.toLocaleString('ko-KR')}` : null,
        top.pushedAt ? pushedText(dateLabel(top.pushedAt, now)) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : allFailed
      ? REPO_COPY.infoFailedShort
      : '';

  return (
    <section
      className={s.info}
      aria-label={REPO_COPY.info}
      data-repo-info=""
      ref={box}
      onFocus={() => (hadFocus.current = true)}
      onBlur={() => (hadFocus.current = false)}
    >
      {beside ? (
        <SectionHeader title={REPO_COPY.info} />
      ) : (
        <h2 className={s.foldHead}>
          <button
            type="button"
            className={s.fold}
            aria-expanded={opened}
            aria-controls={opened ? `${id}body` : undefined}
            aria-labelledby={`${id}name`}
            aria-describedby={!opened && summary ? `${id}summary` : undefined}
            onClick={() => {
              setMark(mark, { expanded: !opened });
              setOpened(!opened);
            }}
          >
            <strong id={`${id}name`}>{REPO_COPY.info}</strong>
            {opened ? null : <span className={s.summary} id={`${id}summary`}>{waitingTop ? <Skeleton width={140} height={12} /> : summary}</span>}
            <Icon name="chevD" size={18} />
          </button>
        </h2>
      )}
      {open ? (
        <div className={s.body} id={`${id}body`}>
          {waitingTop ? <AllLines /> : null}
          {top ? <Top {...top} now={now} /> : null}
          {languages?.items.length ? <Languages value={languages} /> : null}
          {people ? <People value={people} /> : server && !github.errors.contributors && !askMore && working !== 'more' ? <PeopleLines /> : null}
          {askMore || working === 'more' ? (
            <div>
              <Button variant="outline" size="sm" fullWidth loading={working === 'more'} onClick={() => press('more', server ? ['contributors'] : REST)}>
                {REPO_COPY.moreInfo}
              </Button>
            </div>
          ) : null}
          <ReleaseAndDeployment releases={releases} deployments={deployments} nameWithOwner={nameWithOwner} now={now} />
          {note ? (
            <div className={s.note} role="status">
              <p>{note}</p>
              {canRetry || working === 'retry' ? (
                <Button variant="outline" size="xs" icon="refresh" loading={working === 'retry'} onClick={() => press('retry', failed)}>
                  {REPO_COPY.retry}
                </Button>
              ) : null}
            </div>
          ) : null}
          {asOf ? <p className={s.asOf}>{asOf}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/** 넓으면 h2 '레포 정보', 좁으면 접는 버튼 */
function focusTitle(box: HTMLElement | null) {
  const title = box?.querySelector<HTMLElement>('h2 > button') ?? box?.querySelector<HTMLElement>('h2');
  if (title?.tagName === 'H2') title.tabIndex = -1;
  title?.focus({ preventScroll: true });
}

function Section({ part, title, count, children }: { part: InfoPart; title: string; count?: string; children: ReactNode }) {
  return (
    <section className={s.sec}>
      <h3 className={s.head} tabIndex={-1} data-info={part}>
        {title}
        {count ? <span>{count}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function Top({ homepageUrl, topics, stars, forks, pushedAt, now }: { homepageUrl: string | null; topics: readonly string[]; stars: number; forks: number; pushedAt: string | null; now: string }) {
  const site = siteOf(homepageUrl);
  if (!site && !topics.length && !stars && !forks && !pushedAt) return null;
  return (
    <div className={s.top}>
      {site?.href ? (
        <ExternalLinkButton href={site.href} size="sm" className={s.site} nofollow>
          <span>
            <VisuallyHidden>{`${REPO_COPY.site} `}</VisuallyHidden>
            {site.text}
          </span>
        </ExternalLinkButton>
      ) : site ? (
        <p className={s.siteText}>{site.text}</p>
      ) : null}
      {topics.length ? (
        <ul className={s.topics} aria-label={REPO_COPY.topics}>
          {topics.slice(0, TOPICS_SHOWN).map((t) => (
            <li key={t}>
              <Pill tone="mute">{t}</Pill>
            </li>
          ))}
          {topics.length > TOPICS_SHOWN ? <li className={s.more}>{moreCount(topics.length - TOPICS_SHOWN, '개')}</li> : null}
        </ul>
      ) : null}
      <RepoMeta repo={{ primaryLanguage: null, languageColor: null, stargazerCount: stars, forkCount: forks }} date={pushedAt ? pushedText(dateLabel(pushedAt, now)) : null} />
    </div>
  );
}

/** 막대와 점은 모든 언어의 색을 알 때만. 공개 API는 색을 주지 않는다 */
function Languages({ value }: { value: GithubLanguages }) {
  const shares = languageShares(value);
  const colored = value.items.every((l) => dotColor(l.color));
  const colorOf = (color: string | null) => dotColor(color) ?? 'var(--ink-4)';
  return (
    <Section part="languages" title={REPO_COPY.languages}>
      {colored ? (
        <div className={s.bar} aria-hidden="true">
          {shares.map((l) => (
            <i key={l.name ?? ''} style={{ flexGrow: l.bytes, background: colorOf(l.color) }} />
          ))}
        </div>
      ) : null}
      <ul className={s.langs}>
        {shares.map((l) => (
          <li key={l.name ?? ''}>
            {colored ? <i className={s.dot} style={{ background: colorOf(l.color) }} aria-hidden="true" /> : null}
            <b>{l.name ?? REPO_COPY.otherLanguages}</b>
            <span>{l.percent}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** 회원이면 프로필로 간다. 회원인 것을 나중에 알아도 아무것도 밀리지 않게 자리의 크기는 늘 같다 */
function People({ value: { people, hasMore } }: { value: GithubContributors }) {
  const profilePath = useProfilePath();
  const shown = people.slice(0, PEOPLE_SHOWN);
  const githubIds = shown.filter((p) => !p.isBot).map((p) => p.id);
  const members = useQuery(RepoContributorMembersQuery, { variables: { githubIds }, skip: githubIds.length === 0, fetchPolicy: 'cache-first' }).data?.githubMembers ?? [];
  if (!people.length) return null;
  return (
    <Section part="contributors" title={REPO_COPY.contributors} count={`${people.length}명${hasMore ? ' 이상' : ''}`}>
      <ul className={s.people}>
        {shown.map((p) => {
          const memberId = members.find((m) => m.githubId === p.id)?.memberId;
          const who = (
            <>
              <Avatar name={p.login} imageUrl={p.avatarUrl} size={24} />
              <span>{p.login}</span>
            </>
          );
          return (
            <li key={p.id}>
              {memberId ? (
                <Link to={profilePath(memberId)} className={`${s.who} ${s.member}`}>
                  {who}
                </Link>
              ) : (
                <span className={s.who}>{who}</span>
              )}
            </li>
          );
        })}
        {people.length > PEOPLE_SHOWN ? <li className={s.more}>{moreCount(people.length - PEOPLE_SHOWN, '명', hasMore)}</li> : null}
      </ul>
    </Section>
  );
}

/** 상태를 모르거나 내려간 배포는 그림도 글자도 없이 이름과 날짜만 */
const DEPLOYMENT: Partial<Record<GithubDeploymentState, { icon: IconName; tone: string | undefined; text: string }>> = {
  SUCCESS: { icon: 'check', tone: s.ok, text: REPO_COPY.deployed },
  FAILURE: { icon: 'x', tone: s.bad, text: REPO_COPY.deployFailed },
  IN_PROGRESS: { icon: 'clock', tone: undefined, text: REPO_COPY.deploying },
};

function ReleaseAndDeployment({ releases, deployments, nameWithOwner, now }: { releases?: GithubReleases; deployments?: GithubDeployments; nameWithOwner: string; now: string }) {
  const release = releases?.totalCount ? releases.latest : null;
  const deployment = deployments?.latest;
  if (!releases?.totalCount && !deployment) return null;
  const href = release ? releaseHref(release.url, nameWithOwner) : null;
  const state = deployment ? DEPLOYMENT[deployment.state] : undefined;
  return (
    <div className={s.pair}>
      {releases?.totalCount ? (
        <Section part="releases" title={REPO_COPY.releases} count={`${releases.totalCount.toLocaleString('ko-KR')}개`}>
          {release ? (
            <p className={s.line}>
              {href ? (
                <ExternalLinkButton href={href} size="xs" className={s.release} nofollow>
                  <span>{release.tagName}</span>
                </ExternalLinkButton>
              ) : (
                <span className={s.name}>{release.tagName}</span>
              )}
              {release.publishedAt ? <small>{dateLabel(release.publishedAt, now)}</small> : null}
            </p>
          ) : null}
        </Section>
      ) : null}
      {deployment ? (
        <Section part="deployments" title={REPO_COPY.deployments}>
          <p className={s.line}>
            <span className={s.deployed}>
              {state ? <Icon name={state.icon} size={14} strokeWidth={state.icon === 'clock' ? undefined : 2.6} className={state.tone} /> : null}
              {deployment.state === 'SUCCESS' ? <VisuallyHidden>{`${REPO_COPY.deployed}, `}</VisuallyHidden> : null}
              <span className={s.name}>{deployment.environment}</span>
            </span>
            <small>{[deployment.state === 'SUCCESS' ? null : state?.text, dateLabel(deployment.updatedAt, now)].filter(Boolean).join(' · ')}</small>
          </p>
        </Section>
      ) : null}
    </div>
  );
}

const SK_TOP = [
  ['100%', 32],
  ['60%', 12],
] as const;
const SK_LANGUAGES = [
  ['40%', 14],
  ['100%', 8],
  ['75%', 12],
] as const;
const SK_PEOPLE = [
  ['40%', 14],
  ['85%', 24],
  ['55%', 24],
] as const;
const Lines = ({ of }: { of: readonly (readonly [string, number])[] }) => (
  <div className={s.top} aria-hidden="true">
    {of.map(([width, height], i) => (
      <Skeleton key={i} width={width} height={height} radius={4} />
    ))}
  </div>
);
const AllLines = () => (
  <>
    <Lines of={SK_TOP} />
    <Lines of={SK_LANGUAGES} />
    <Lines of={SK_PEOPLE} />
  </>
);
/** 칩 두 줄과 같은 높이 */
const PeopleLines = () => (
  <section className={s.sec} aria-hidden="true">
    <h3 className={s.head}>{REPO_COPY.contributors}</h3>
    <div className={`${s.people} ${s.peopleLines}`}>
      <Skeleton width="85%" height={32} radius={4} />
      <Skeleton width="55%" height={32} radius={4} />
    </div>
  </section>
);

/** 첫 화면 뼈대 안의 자리 — 받은 뒤 파일 목록이 밀리거나 폭이 바뀌지 않게. 읽는 말은 바깥 뼈대가 한다 */
export function InfoPlaceholder() {
  const beside = useMedia(BESIDE);
  return (
    <div className={s.info} aria-hidden="true">
      {beside ? (
        <>
          <SectionHeader title={REPO_COPY.info} />
          <div className={s.body}>
            <AllLines />
          </div>
        </>
      ) : (
        <div className={s.fold}>
          <strong>{REPO_COPY.info}</strong>
          <span className={s.summary}>
            <Skeleton width={140} height={12} />
          </span>
          <Icon name="chevD" size={18} />
        </div>
      )}
    </div>
  );
}

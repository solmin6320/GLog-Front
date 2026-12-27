import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { markOf, setMark } from '@/features/repoView/lib/marks';
import { ExternalLinkButton, Icon, LoadMore, Pill, VisuallyHidden } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { PROFILE_COPY } from '../copy';
import { dotColor, FIRST_SHOWN, type GitHubRepo, type Target } from '../github';
import g from '../github.module.css';

/** 프로필 GitHub 구역과 조직 화면(PR-04)이 함께 쓰는 줄 (시각규격 25절) */
const count = (n: number) => n.toLocaleString('ko-KR');

/**
 * 레포 · 프로젝트 줄 — 처음 6줄, [더 보기]로 받은 것 모두 (38-6). 다시 부르지 않는다.
 * 펼친 것은 방문 기록에 적어 둔다 — 줄을 눌러 들어갔다가 뒤로 와도 그대로다.
 */
export function Rows<T>({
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
  const mark = `${useLocation().key}#${labelledBy}`;
  const [expanded, setExpanded] = useState(() => markOf(mark).expanded === true);
  const listRef = useRef<HTMLUListElement>(null);
  const pressed = useRef(false);
  // 누른 [더 보기]가 사라지므로 커서를 새로 펼친 첫 줄로 옮긴다. 링크가 없는 줄이면 줄 자체로. 펼친 채로 돌아온 때는 옮기지 않는다
  useEffect(() => {
    if (!expanded || !pressed.current) return;
    pressed.current = false;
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
      <LoadMore hasMore={hasMore} loading={false} onLoadMore={() => {
          pressed.current = true;
          setMark(mark, { expanded: true });
          setExpanded(true);
        }} endText={null} />
      {moreUrl ? <MoreOnGithub href={moreUrl} afterLoadMore={hasMore} /> : null}
    </>
  );
}

export function MoreOnGithub({ href, afterLoadMore = false }: { href: string; afterLoadMore?: boolean }) {
  return (
    <div className={cx(g.more, afterLoadMore && g.moreAfterLoad)}>
      <ExternalLinkButton href={href} variant="outline" size="xs">
        {PROFILE_COPY.moreOnGithub}
      </ExternalLinkButton>
    </div>
  );
}

/** 이름(링크) · '포크' · '닫힘' 표시 · 설명. 링크 이름은 이름뿐이고 누름 영역만 카드 · 줄 전체다 (38-5) */
export function Item({ name, to, mark, linked, desc }: { name: string; to: Target; mark: string | null; linked: boolean; desc: string | null | undefined }) {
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

export type RepoMetaFields = Pick<GitHubRepo, 'primaryLanguage' | 'languageColor' | 'stargazerCount' | 'forkCount'>;

/** 언어 · 별 · 포크 · 날짜. 없는 칸 · 0은 빼고, 하나도 없으면 줄째 없다 (38-3) */
export function RepoMeta({ repo, date }: { repo: RepoMetaFields; date?: string | null }) {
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

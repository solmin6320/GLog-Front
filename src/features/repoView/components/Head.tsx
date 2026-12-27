import { Link } from 'react-router';
import { paths, type ProfilePlace } from '@/shared/lib/paths';
import { LinkButton, PageTitle, Pill } from '@/shared/ui';
import { originText, REPO_COPY } from '../copy';
import { GithubButton } from './Failure';
import s from '../repoView.module.css';

/**
 * 머리 — 세 화면이 같다 (흐름문구 41-4). 설명은 첫 화면만.
 * license: 이름 = [라이선스 보기] · null = '맨 위 폴더에 라이선스 파일이 없어요.' · undefined = 목록을 모르거나 빈 레포(줄째 뺀다)
 */
export function Head({
  place,
  repo,
  isFork,
  description,
  nameWithOwner,
  license,
  githubHref,
  noticeId,
}: {
  place: ProfilePlace;
  repo: string;
  isFork: boolean;
  description?: string | null;
  nameWithOwner?: string | null;
  license?: string | null;
  githubHref?: string | null;
  noticeId?: string | null;
}) {
  const hasActions = Boolean(license || githubHref || noticeId);
  return (
    <PageTitle
      title={repo}
      meta={isFork ? <Pill tone="mute">{REPO_COPY.fork}</Pill> : null}
      sub={
        description || nameWithOwner || license === null ? (
          <>
            {description ? <span className={s.desc}>{description}</span> : null}
            <span className={s.origin}>
              {nameWithOwner ? <span>{originText(nameWithOwner)}</span> : null}
              {license === null ? <span>{REPO_COPY.noLicense}</span> : null}
            </span>
          </>
        ) : null
      }
      actions={
        hasActions ? (
          <div className={s.acts}>
            {license ? (
              <LinkButton to={paths.profileRepoFile(place, repo, [license])} variant="outline" size="xs">
                {REPO_COPY.license}
              </LinkButton>
            ) : null}
            <GithubButton href={githubHref ?? null} size="xs" />
            {noticeId ? (
              <LinkButton to={paths.notice(noticeId)} variant="outline" size="xs">
                {REPO_COPY.copyright}
              </LinkButton>
            ) : null}
          </div>
        ) : null
      }
    />
  );
}

/** 레포 안 위치 (41-2). `/`는 앞 칸 끝에 붙는 CSS 글자다 */
export function RepoPath({ place, repo, path }: { place: ProfilePlace; repo: string; path: readonly string[] }) {
  return (
    <nav aria-label={REPO_COPY.pathNav}>
      <ol className={s.path}>
        <li>
          <Link to={paths.profileRepo(place, repo)}>{repo}</Link>
        </li>
        {path.map((name, i) => (
          <li key={i}>
            {i === path.length - 1 ? <span aria-current="page">{name}</span> : <Link to={paths.profileRepoFolder(place, repo, path.slice(0, i + 1))}>{name}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

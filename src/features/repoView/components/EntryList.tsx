import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { GithubEntry } from '@/shared/api/github';
import { paths, type ProfilePlace } from '@/shared/lib/paths';
import { Icon, LoadMore, Pill, VisuallyHidden } from '@/shared/ui';
import { REPO_COPY } from '../copy';
import { sizeLabel } from '../lib/files';
import { markOf, setMark } from '../lib/marks';
import s from '../repoView.module.css';

/** 첫 화면에서 처음 보이는 개수 (U-RV1) */
const FIRST = 10;

type RowProps = { entry: GithubEntry; place: ProfilePlace; repo: string; dir: readonly string[]; githubFile: (path: readonly string[]) => string | null };

function Row({ entry: { name, type, size }, place, repo, dir, githubFile }: RowProps) {
  const path = [...dir, name];
  // 서브모듈은 GitHub 주소도 404라 링크를 만들지 않는다. 심볼릭 링크는 안에서 열면 가리키는 경로 글자만 나와 GitHub로 보낸다 (41-5)
  const outside = type === 'SYMLINK' ? githubFile(path) : null;
  const plain = type === 'SUBMODULE' || (type === 'SYMLINK' && outside === null);
  return (
    <li className={plain ? s.row : `${s.row} ${s.open}`}>
      <span className={type === 'DIRECTORY' ? `${s.ico} ${s.dirIco}` : s.ico}>
        <Icon name={type === 'DIRECTORY' || type === 'SUBMODULE' ? 'folder' : 'file'} size={16} />
      </span>
      <span className={s.nameBox}>
        {plain ? (
          <span className={`${s.name} ${s.plain}`}>{name}</span>
        ) : (
          <span className={s.name}>
            {outside !== null ? (
              <a className={s.link} href={outside} target="_blank" rel="noopener noreferrer">
                {name}
                <Icon name="ext" size={12} />
                <VisuallyHidden>, 새 탭에서 열려요</VisuallyHidden>
              </a>
            ) : (
              <Link className={s.link} to={type === 'DIRECTORY' ? paths.profileRepoFolder(place, repo, path) : paths.profileRepoFile(place, repo, path)}>
                {name}
                {type === 'DIRECTORY' ? <VisuallyHidden>, 폴더</VisuallyHidden> : null}
              </Link>
            )}
          </span>
        )}
        {type === 'SYMLINK' ? <Pill tone="mute">{REPO_COPY.symlink}</Pill> : null}
        {type === 'SUBMODULE' ? <Pill tone="mute">{REPO_COPY.submodule}</Pill> : null}
      </span>
      {size !== null ? <span className={s.size}>{sizeLabel(size)}</span> : null}
    </li>
  );
}

/**
 * 파일 목록 (41-5). fold: 첫 화면 — 10개까지 보이고 [더 보기]로 나머지를 편다. 편 것은 뒤로 와도 그대로다(41-8).
 * '파일이 많아 500개까지만…'은 다 펼친 뒤에 보인다.
 */
export function EntryList({ entries, truncated, label, fold = false, ...row }: { entries: readonly GithubEntry[]; truncated: boolean; label: string; fold?: boolean } & Omit<RowProps, 'entry'>) {
  const { key } = useLocation();
  const [open, setOpen] = useState(() => !fold || markOf(key).expanded === true);
  const list = useRef<HTMLUListElement>(null);
  const focusNext = useRef(false);
  const all = open || entries.length <= FIRST;
  useEffect(() => {
    if (fold && open) setMark(key, { expanded: true });
    // 누른 [더 보기]가 사라지므로 커서를 새로 나온 첫 줄로 옮긴다
    if (focusNext.current && open) {
      focusNext.current = false;
      const next = [...(list.current?.children ?? [])].slice(FIRST).find((li) => li.querySelector('a'));
      next?.querySelector('a')?.focus({ preventScroll: true });
    }
  }, [fold, open, key]);
  return (
    <>
      <ul ref={list} className={s.list} aria-label={label}>
        {(all ? entries : entries.slice(0, FIRST)).map((entry) => (
          <Row key={entry.name} entry={entry} {...row} />
        ))}
      </ul>
      {all ? null : (
        <div className={s.moreShown}>
          <LoadMore
            hasMore
            loading={false}
            onLoadMore={() => {
              focusNext.current = true;
              setOpen(true);
            }}
          />
        </div>
      )}
      {all && truncated ? <p className={s.cut}>{REPO_COPY.entriesCut}</p> : null}
    </>
  );
}

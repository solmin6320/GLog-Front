import { useState } from 'react';
import { Navigate } from 'react-router';
import { type GithubError, IMAGE_MAX_BYTES, TEXT_MAX_BYTES, folder, imageHead, knownEntry, rawFileUrl, textFile } from '@/shared/api/github';
import { paths } from '@/shared/lib/paths';
import { Card, EmptyState, SectionHeader } from '@/shared/ui';
import { REPO_COPY } from '../copy';
import { type FileView, fileViewOf, sizeLabel } from '../lib/files';
import type { LinkContext } from '../lib/links';
import { useGithub } from '../lib/useGithub';
import { Code } from './Code';
import { EntryList } from './EntryList';
import { Failure, GithubButton, Gone } from './Failure';
import { Markdown, MARKDOWN_MAX_BYTES, PlainText } from './Markdown';
import { ArticleSkeleton, CodeSkeleton, FolderSkeleton, ImageSkeleton } from './Skeletons';
import s from '../repoView.module.css';

export type InsideProps = {
  context: Omit<LinkContext, 'dir'>;
  path: readonly string[];
  /** 이 폴더 · 파일의 [GitHub에서 보기] 주소 */
  href: string | null;
  githubFile: (path: readonly string[]) => string | null;
};

export function InsideTitle({ name, size = null }: { name: string; size?: number | null }) {
  return (
    <div className={s.fileHead}>
      <SectionHeader title={name} right={size === null ? undefined : sizeLabel(size)} focusTarget />
    </div>
  );
}

/** 폴더 (41-7). 한 단계만, 처음부터 모두 펼친다 */
export function RepoFolder({ context, path, href, githubFile }: InsideProps) {
  const state = useGithub(folder(context.nameWithOwner, context.sha, path));
  const name = path.at(-1)!;
  if (state.status === 'error' && state.error.kind === 'notFound') return <Gone userId={context.userId} repo={context.repo} />;
  return (
    <>
      <InsideTitle name={name} />
      {state.status === 'ok' ? (
        <EntryList entries={state.data.entries} truncated={state.data.truncated} label={name} userId={context.userId} repo={context.repo} dir={path} githubFile={githubFile} />
      ) : state.status === 'error' ? (
        <Failure error={state.error} href={href} onRetry={state.retry} />
      ) : (
        <FolderSkeleton />
      )}
    </>
  );
}

/** 파일 (41-7). 종류를 이름과 목록의 크기로 먼저 가려, 볼 수 없는 것은 받지 않는다 */
export function RepoFile(props: InsideProps) {
  const { context, path, href } = props;
  const name = path.at(-1)!;
  const known = knownEntry(context.nameWithOwner, context.sha, path);
  const view = fileViewOf(name);
  const size = known?.size ?? null;
  if (known?.type === 'DIRECTORY') return <Navigate to={paths.profileRepoFolder(context.userId, context.repo, path)} replace />;
  if (view.kind === 'image') return <ImageFile {...props} name={name} knownSize={size} />;
  const refused = view.kind === 'binary' ? REPO_COPY.binary : size !== null && size > TEXT_MAX_BYTES ? REPO_COPY.tooBig : null;
  if (refused) {
    return (
      <>
        <InsideTitle name={name} size={size} />
        <EmptyState title={refused} action={<GithubButton href={href} />} />
      </>
    );
  }
  return <TextFile {...props} name={name} knownSize={size} view={view} />;
}

/** `blob` 주소가 404면 폴더인지 한 번 묻는다 — README의 `[문서](docs)`는 누르기 전에 알 수 없다 (41-7) */
function MissingFile({ context, path, href, name }: InsideProps & { name: string }) {
  const asFolder = useGithub(folder(context.nameWithOwner, context.sha, path));
  if (asFolder.status === 'ok') return <Navigate to={paths.profileRepoFolder(context.userId, context.repo, path)} replace />;
  if (asFolder.status === 'error' && asFolder.error.kind === 'notFound') return <Gone userId={context.userId} repo={context.repo} />;
  return (
    <>
      <InsideTitle name={name} />
      {asFolder.status === 'error' ? <Failure error={asFolder.error} href={href} onRetry={asFolder.retry} /> : <CodeSkeleton />}
    </>
  );
}

function failed(props: InsideProps & { name: string }, size: number | null, error: GithubError, retry: () => void) {
  if (error.kind === 'notFound') return <MissingFile {...props} />;
  return (
    <>
      <InsideTitle name={props.name} size={size} />
      <Failure error={error} href={props.href} onRetry={retry} />
    </>
  );
}

function ImageFile({ knownSize, ...props }: InsideProps & { name: string; knownSize: number | null }) {
  const { context, path, href, name } = props;
  const { nameWithOwner, sha } = context;
  // 목록을 거치지 않아 크기를 모르면 바이트 수만 먼저 묻는다
  const head = useGithub(knownSize === null ? imageHead(nameWithOwner, sha, path) : null);
  if (head.status === 'error') return failed(props, null, head.error, head.retry);
  const size = knownSize ?? (head.status === 'ok' ? head.data.size : null);
  return (
    <>
      <InsideTitle name={name} size={size} />
      {head.status === 'loading' ? (
        <ImageSkeleton />
      ) : size !== null && size > IMAGE_MAX_BYTES ? (
        <EmptyState title={REPO_COPY.imageTooBig} action={<GithubButton href={href} />} />
      ) : (
        <Picture key={path.join('/')} src={rawFileUrl(nameWithOwner, sha, path)} name={name} href={href} />
      )}
    </>
  );
}

/** svg도 `<img>`로만 그린다 — 안의 스크립트가 돌지 않는다 */
function Picture({ src, name, href }: { src: string; name: string; href: string | null }) {
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading');
  if (state === 'failed') return <EmptyState title={REPO_COPY.imageFailed} action={<GithubButton href={href} />} />;
  return (
    <>
      {state === 'loading' ? <ImageSkeleton /> : null}
      <div className={state === 'ok' ? s.image : s.waiting}>
        <img src={src} alt={name} referrerPolicy="no-referrer" onLoad={() => setState('ok')} onError={() => setState('failed')} />
      </div>
    </>
  );
}

function TextFile({ knownSize, view, ...props }: InsideProps & { name: string; knownSize: number | null; view: FileView }) {
  const { context, path, href, name } = props;
  const state = useGithub(knownSize === 0 ? null : textFile(context.nameWithOwner, context.sha, path));
  if (state.status === 'error') return failed(props, knownSize, state.error, state.retry);
  const file = state.status === 'ok' ? state.data : null;
  const size = file?.kind === 'text' ? file.size : knownSize;
  const docKey = `${context.nameWithOwner}@${context.sha}:${path.join('/')}`;
  return (
    <>
      <InsideTitle name={name} size={size} />
      {size === 0 ? (
        <EmptyState title={REPO_COPY.emptyFile} />
      ) : file === null ? (
        view.kind === 'code' ? (
          <CodeSkeleton />
        ) : (
          <Card>
            <ArticleSkeleton />
          </Card>
        )
      ) : file.kind !== 'text' ? (
        <EmptyState title={file.kind === 'binary' ? REPO_COPY.binary : REPO_COPY.tooBig} action={<GithubButton href={href} />} />
      ) : view.kind === 'code' ? (
        <Code key={docKey} docKey={docKey} text={file.text} language={view.language} fileName={name} />
      ) : (
        <Card>
          {view.kind === 'markdown' && file.size <= MARKDOWN_MAX_BYTES ? (
            <Markdown key={docKey} docKey={docKey} text={file.text} context={{ ...context, dir: path.slice(0, -1) }} fileName={name} />
          ) : (
            <PlainText text={file.text} />
          )}
        </Card>
      )}
    </>
  );
}

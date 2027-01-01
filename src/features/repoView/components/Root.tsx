import { type ReactNode, useEffect } from 'react';
import { useClock } from '@/session';
import type { GithubFolder, GithubReadme } from '@/shared/api/github';
import { asOfLabel } from '@/shared/lib/format';
import { paths, type ProfilePlace } from '@/shared/lib/paths';
import { Card, EmptyState, LinkButton, SectionHeader } from '@/shared/ui';
import { branchText, REPO_COPY } from '../copy';
import { fileViewOf } from '../lib/files';
import type { LinkContext } from '../lib/links';
import { EntryList } from './EntryList';
import { GithubButton } from './Failure';
import { Markdown, PlainText, PrepareMarkdown } from './Markdown';
import s from '../repoView.module.css';

/** 기준 시각 줄 (41-5의 2). 브라우저가 대신 받은 첫 화면에는 없다 */
export function Stamp({ branch, fetchedAt }: { branch: string | null; fetchedAt: string | null }) {
  const asOf = asOfLabel(fetchedAt, useClock().now);
  if (!asOf) return null;
  return (
    <p className={s.stamp}>
      <span>{branchText(branch, asOf)}</span>
      <span>{REPO_COPY.freshness}</span>
    </p>
  );
}

type GithubLink = (path: readonly string[]) => string | null;

export function RootFiles({ root, place, repo, githubFile }: { root: GithubFolder; place: ProfilePlace; repo: string; githubFile: GithubLink }) {
  return (
    <>
      <SectionHeader title={REPO_COPY.files} focusTarget />
      <EntryList entries={root.entries} truncated={root.truncated} label={REPO_COPY.files} fold place={place} repo={repo} dir={[]} githubFile={githubFile} />
    </>
  );
}

export function ReadmeSection({ title = REPO_COPY.readme, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={s.readme}>
      <SectionHeader title={title} focusTarget />
      {children}
    </section>
  );
}

type ReadmeSource = { readme: GithubReadme | null; docKey: string; context: Omit<LinkContext, 'dir'> };

/** 새 README를 먼저 만들고 알린다. 바꾸는 순간 뼈대로 돌아가면 화면이 줄어 보던 자리를 잃는다 (41-21 ④) */
export function PrepareReadme({ readme, docKey, context, onReady }: ReadmeSource & { onReady: () => void }) {
  const path = readme?.path.split('/') ?? [];
  if (!readme?.text || fileViewOf(path.at(-1)!).kind !== 'markdown') return <Ready onReady={onReady} />;
  return <PrepareMarkdown docKey={docKey} text={readme.text} context={{ ...context, dir: path.slice(0, -1) }} onReady={onReady} />;
}
function Ready({ onReady }: { onReady: () => void }) {
  useEffect(() => onReady(), [onReady]);
  return null;
}

export function Readme({ readme, docKey, context, githubFile }: ReadmeSource & { githubFile: GithubLink }) {
  if (!readme) {
    return (
      <ReadmeSection>
        <EmptyState size="sm" title={REPO_COPY.readmeNone} />
      </ReadmeSection>
    );
  }
  const path = readme.path.split('/');
  const name = path.at(-1)!;
  if (readme.text === '') {
    return (
      <ReadmeSection title={name}>
        {readme.truncated ? (
          <EmptyState size="sm" title={REPO_COPY.readmeTooBig} action={<GithubButton href={githubFile(path)} />} />
        ) : (
          <EmptyState size="sm" title={REPO_COPY.emptyFile} />
        )}
      </ReadmeSection>
    );
  }
  return (
    <ReadmeSection title={name}>
      <Card>
        {fileViewOf(name).kind === 'markdown' ? (
          <Markdown docKey={docKey} text={readme.text} context={{ ...context, dir: path.slice(0, -1) }} fileName={name} />
        ) : (
          <PlainText text={readme.text} />
        )}
        {readme.truncated ? (
          <div className={s.foot}>
            <span>{REPO_COPY.readmeCut}</span>
            <LinkButton to={paths.profileRepoFile(context.place, context.repo, path)} variant="outline" size="xs">
              {REPO_COPY.readmeAll}
            </LinkButton>
          </div>
        ) : null}
      </Card>
    </ReadmeSection>
  );
}

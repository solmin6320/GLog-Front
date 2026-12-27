import { useEffect, useRef, useState } from 'react';
import { useNavigationType } from 'react-router';
import type { GithubError } from '@/shared/api/github';
import { hourLabel } from '@/shared/lib/format';
import { useStateDocumentTitle } from '@/shared/lib/documentTitle';
import { kstPartsOf } from '@/shared/lib/kst';
import { paths, type ProfilePlace } from '@/shared/lib/paths';
import { Button, EmptyState, ExternalLinkButton, LinkButton } from '@/shared/ui';
import { REPO_COPY, resumeText } from '../copy';
import s from '../repoView.module.css';

export function GithubButton({ href, size = 'sm' }: { href: string | null; size?: 'xs' | 'sm' }) {
  return href ? (
    <ExternalLinkButton href={href} size={size}>
      {REPO_COPY.github}
    </ExternalLinkButton>
  ) : null;
}

/** 풀리는 시각이 지났는지. 지나는 순간 다시 그린다 */
function usePassed(at: number | null): boolean {
  const [passedAt, setPassedAt] = useState(() => (at !== null && Date.now() >= at ? at : null));
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setPassedAt(at), Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [at]);
  return at === null || passedAt === at;
}

/** 분은 올림, KST. 'N분 뒤'로 쓰지 않는다 — 기기 시계가 틀려도 적힌 시각은 맞다 (흐름문구 41-9) */
function resumeLabel(at: number): string {
  const p = kstPartsOf(new Date(Math.ceil(at / 60_000) * 60_000).toISOString());
  return hourLabel(p.hour, p.minute);
}

/** GitHub에서 못 받았을 때 본문 자리 (41-9). 머리 · 레포 안 위치는 부르는 쪽이 그대로 둔다 */
export function Failure({ error, href, onRetry }: { error: GithubError; href: string | null; onRetry: () => void }) {
  const passed = usePassed(error.kind === 'limit' ? error.resumeAt : null);
  const retry = (
    <Button variant="outline" size="sm" icon="refresh" onClick={onRetry}>
      {REPO_COPY.retry}
    </Button>
  );
  const copy =
    // 401은 다시 눌러도 같다 — [다시 시도] 없이 GitHub로만 보낸다
    error.kind === 'blocked'
      ? { title: REPO_COPY.failed, body: REPO_COPY.blocked }
      : error.kind === 'offline'
      ? { title: REPO_COPY.offline, body: REPO_COPY.offlineBody }
      : error.kind === 'limit'
        ? { title: REPO_COPY.limit, body: error.resumeAt === null ? REPO_COPY.later : resumeText(resumeLabel(error.resumeAt)) }
        : { title: REPO_COPY.failed, body: REPO_COPY.later };
  return (
    <div role="status">
      <EmptyState
        title={copy.title}
        body={copy.body}
        action={
          <>
            {error.kind === 'offline' ? null : <GithubButton href={href} />}
            {passed && error.kind !== 'blocked' ? retry : null}
          </>
        }
      />
    </div>
  );
}

/** 없는 경로 (41-7). h2가 없으므로 옮겨 온 커서가 `body`로 떨어지면 이 상자가 받는다 */
export function Gone({ place, repo }: { place: ProfilePlace; repo: string }) {
  useStateDocumentTitle(REPO_COPY.goneTitle);
  const box = useRef<HTMLDivElement>(null);
  const type = useNavigationType();
  useEffect(() => {
    if (type !== 'POP' && document.activeElement === document.body) box.current?.focus({ preventScroll: true });
  }, [type]);
  return (
    <div ref={box} role="status" tabIndex={-1} className={s.gone}>
      <EmptyState
        title={REPO_COPY.gone}
        body={REPO_COPY.goneBody}
        action={
          <LinkButton to={paths.profileRepo(place, repo)} variant="outline" size="sm">
            {REPO_COPY.toRoot}
          </LinkButton>
        }
      />
    </div>
  );
}

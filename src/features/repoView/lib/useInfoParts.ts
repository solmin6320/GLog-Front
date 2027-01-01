import { useEffect, useState } from 'react';
import { contributors, deployments, GithubError, languages, releases, repository } from '@/shared/api/github';

/** 레포 정보 가운데 브라우저가 GitHub에서 받는 것 */
export type InfoPart = 'repo' | 'languages' | 'contributors' | 'releases' | 'deployments';
const PARTS: readonly InfoPart[] = ['repo', 'languages', 'contributors', 'releases', 'deployments'];

/**
 * wanted를 함께 받는다. 이미 받은 것은 첫 그리기부터 있다 — 뒤로 가기가 바로 그려진다.
 * 함께 부른 것은 모두 끝난 뒤 한 번에 보인다. 하나씩 나오면 좁은 화면에서 아래 파일 목록이 여러 번 밀린다.
 */
export function useInfoParts(nameWithOwner: string, wanted: readonly InfoPart[]) {
  const all = {
    repo: repository(nameWithOwner),
    languages: languages(nameWithOwner),
    contributors: contributors(nameWithOwner),
    releases: releases(nameWithOwner),
    deployments: deployments(nameWithOwner),
  };
  const received = PARTS.filter((p) => all[p].peek() !== undefined);
  const [errors, setErrors] = useState<Partial<Record<InfoPart, GithubError>>>({});
  const [, setRound] = useState(0);
  const [shown, setShown] = useState(received);
  const missing = wanted.filter((p) => !received.includes(p) && !errors[p]);
  const settled = missing.length === 0;
  if (settled && shown.length !== received.length) setShown(received);

  const key = missing.join();
  useEffect(() => {
    for (const p of missing) {
      // 이미 부르고 있는 것은 github.ts가 다시 부르지 않는다
      all[p].load().then(
        () => setRound((n) => n + 1),
        (e: unknown) => setErrors((now) => ({ ...now, [p]: e instanceof GithubError ? e : new GithubError('failed') })),
      );
    }
    // 받을 것은 레포와 missing으로 정해진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameWithOwner, key]);

  const visible = (p: InfoPart) => (settled ? received : shown).includes(p);
  const value = <P extends InfoPart>(p: P) => (visible(p) ? (all[p].peek() as ReturnType<(typeof all)[P]['peek']>) : undefined);
  return {
    repo: value('repo'),
    languages: value('languages'),
    contributors: value('contributors'),
    releases: value('releases'),
    deployments: value('deployments'),
    errors,
    /** 부른 것이 모두 끝났다 */
    settled,
    /** 실패를 지운다. wanted에 든 것이면 다시 부른다 */
    retry: (parts: readonly InfoPart[]) => setErrors((now) => Object.fromEntries(Object.entries(now).filter(([p]) => !parts.includes(p as InfoPart)))),
  };
}

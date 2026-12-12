import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useStateDocumentTitle } from '@/shared/lib/documentTitle';
import { usePageHeadingPresent } from '@/shared/lib/pageHeading';
import { paths } from '@/shared/lib/paths';
import { Button, LinkButton } from '../Button';
import { StateArt, type StateArtName } from '../StateArt';
import styles from './FullState.module.css';

export type FullStateKind = 'forbidden' | 'notFound' | 'server' | 'network' | 'deleted';

/**
 * h1은 짧은 첫 문장 하나, 둘째 문장은 보조 문장으로 내린다 (QA 2-6 · design-b flow-copy 1-6절).
 * 표준 문구(messages.ts MSG.notFound · MSG.server)를 둘로 나눈 것이라 뜻은 같다.
 */
const COPY: Record<FullStateKind, { title: string; body?: string }> = {
  forbidden: { title: '이 페이지에 들어올 권한이 없어요.' },
  notFound: { title: '찾는 내용이 없어요.', body: '삭제됐을 수 있어요.' },
  server: { title: '잠시 문제가 생겼어요.', body: '조금 뒤에 다시 시도해 주세요.' },
  network: { title: '인터넷 연결을 확인해 주세요.', body: '연결된 뒤 다시 시도해 주세요.' },
  deleted: { title: '삭제된 글이에요.' },
};

/**
 * 종류별 기본 그림 (design-a visual 13절 2 · 10항). '처음부터 없음'(빈 화분)과 '있었다가 지워짐'(뽑힌 새싹)을 나눈다.
 * art를 주면 그것이 이긴다 — 로그인 취소는 server를 빌리지만 씨앗을 쓴다(13절 3항 (나)).
 */
const DEFAULT_ART: Record<FullStateKind, StateArtName> = {
  notFound: 'emptyPot',
  deleted: 'missing',
  forbidden: 'fence',
  server: 'wilted',
  network: 'cut',
};

/**
 * 떠 있는 동안의 탭 제목 (화면정의서 3-2 · 3-3). 화면 제목보다 앞선다 — 가드 · 화면 안 상태 모두 같은 이름이다 (QA 12-09 M8-1 · M8-2).
 * 삭제된 글은 3-2 상태가 아니라 화면 제목(게시판)을 그대로 둔다.
 */
const STATE_DOC_TITLE: Partial<Record<FullStateKind, string>> = {
  forbidden: '권한 없음',
  notFound: '페이지를 찾을 수 없음',
  server: '잠시 문제가 생겼어요',
  network: '연결 확인 필요',
};

/**
 * 권한 없음 · 없음 · 서버 오류 · 연결 끊김 · 삭제된 글 — 본문 전체를 바꾸는 상태 화면.
 * 기본 버튼: forbidden [홈으로] · notFound [뒤로](히스토리 없으면 홈) · server/network [홈으로][다시 시도](홈에서는 [다시 시도]만) · deleted [목록으로].
 * action을 주면 기본 버튼 대신 그린다. onRetry가 없으면 [다시 시도]는 페이지를 새로 고친다.
 * 버튼은 모두 테두리(outline) md다 — 채운 초록은 [글쓰기] · 폼 제출 · [팀 만들기]에만 쓰고, 예외 화면 버튼은 테두리 그대로다
 * (design-a visual 3-2절 · 10-8절, Q-1, 사용자 결정 2026-12-12).
 * body를 생략하면 종류별 기본 보조 문장을 쓰고, null이면 보조 문장을 그리지 않는다.
 * 탭 제목은 종류별 상태 이름(STATE_DOC_TITLE)으로 바꾸고, docTitle을 주면 그 이름을 쓴다(null이면 바꾸지 않는다).
 * 같은 화면에 화면 제목 h1(PageTitle)이 있으면 상태 제목은 h2다 — h1은 한 화면에 하나 (QA 12-09 M8-2). 모양은 같다.
 * 제목 위 그림은 종류별 기본(DEFAULT_ART)이고, art로 바꾼다. 장식이라 읽지 않는다(13절 9항).
 */
export function FullState({
  kind,
  onRetry,
  title,
  body,
  action,
  docTitle,
  art,
}: {
  kind: FullStateKind;
  onRetry?: () => void;
  title?: string;
  body?: ReactNode | null;
  action?: ReactNode;
  docTitle?: string | null;
  art?: StateArtName;
}) {
  useStateDocumentTitle(docTitle === undefined ? STATE_DOC_TITLE[kind] : docTitle);
  const Heading = usePageHeadingPresent() ? 'h2' : 'h1';
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const copy = COPY[kind];
  const shownBody = body === undefined ? copy.body : body;

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate(paths.home(), { replace: true });
  };
  const retry = onRetry ?? (() => window.location.reload());

  // 두 개면 [이동] 왼쪽, [다시 시도] 오른쪽 — 주 동작을 오른쪽 끝에 둔다 (design-a visual 3-2절, A4 C-20)
  // 지금 주소가 홈이면 [홈으로]는 지금 화면으로 가는 링크라 빼고 [다시 시도]만 둔다 (design-a visual 3-2절 버튼 예외)
  const atHome = pathname === paths.home();
  const retryActions = (
    <>
      {atHome ? null : (
        <LinkButton to={paths.home()} variant="outline">
          홈으로
        </LinkButton>
      )}
      <Button variant="outline" icon="refresh" onClick={retry}>
        다시 시도
      </Button>
    </>
  );

  const defaultAction: Record<FullStateKind, ReactNode> = {
    forbidden: (
      <LinkButton to={paths.home()} variant="outline">
        홈으로
      </LinkButton>
    ),
    notFound: (
      <Button variant="outline" icon="chevL" onClick={goBack}>
        뒤로
      </Button>
    ),
    server: retryActions,
    network: retryActions,
    deleted: (
      <LinkButton to={paths.posts()} variant="outline">
        목록으로
      </LinkButton>
    ),
  };

  return (
    <section className={styles.full} data-kind={kind}>
      <StateArt name={art ?? DEFAULT_ART[kind]} className={styles.art} />
      <Heading className={styles.title}>{title ?? copy.title}</Heading>
      {shownBody ? <div className={styles.body}>{shownBody}</div> : null}
      <div className={styles.action}>{action ?? defaultAction[kind]}</div>
    </section>
  );
}

import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { paths } from '@/shared/lib/paths';
import { Button, LinkButton } from '../Button';
import { Icon, type IconName } from '../Icon';
import styles from './FullState.module.css';

export type FullStateKind = 'forbidden' | 'notFound' | 'server' | 'network' | 'deleted';

/**
 * h1은 짧은 첫 문장 하나, 둘째 문장은 보조 문장으로 내린다 (QA 2-6 · design-b flow-copy 1-6절).
 * 표준 문구(messages.ts MSG.notFound · MSG.server)를 둘로 나눈 것이라 뜻은 같다.
 */
const COPY: Record<FullStateKind, { title: string; body?: string; icon: IconName }> = {
  forbidden: { title: '이 페이지에 들어올 권한이 없어요.', icon: 'lock' },
  notFound: { title: '찾는 내용이 없어요.', body: '삭제됐을 수 있어요.', icon: 'search' },
  server: { title: '잠시 문제가 생겼어요.', body: '조금 뒤에 다시 시도해 주세요.', icon: 'alert' },
  network: { title: '인터넷 연결을 확인해 주세요.', body: '연결된 뒤 다시 시도해 주세요.', icon: 'info' },
  deleted: { title: '삭제된 글이에요.', icon: 'trash' },
};

/**
 * 권한 없음 · 없음 · 서버 오류 · 연결 끊김 · 삭제된 글 — 본문 전체를 바꾸는 상태 화면.
 * 기본 버튼: forbidden [홈으로] · notFound [뒤로](히스토리 없으면 홈) · server/network [홈으로][다시 시도](홈에서는 [다시 시도]만) · deleted [목록으로].
 * action을 주면 기본 버튼 대신 그린다. onRetry가 없으면 [다시 시도]는 페이지를 새로 고친다.
 * 버튼은 모두 테두리(outline) md다 — 채운 초록은 [글쓰기] · 폼 제출에만 쓴다 (design-a visual 3-2절, Q-1).
 * body를 생략하면 종류별 기본 보조 문장을 쓰고, null이면 보조 문장을 그리지 않는다.
 */
export function FullState({
  kind,
  onRetry,
  title,
  body,
  action,
}: {
  kind: FullStateKind;
  onRetry?: () => void;
  title?: string;
  body?: ReactNode | null;
  action?: ReactNode;
}) {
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
      <span className={styles.icon} aria-hidden="true">
        <Icon name={copy.icon} size={24} />
      </span>
      <h1 className={styles.title}>{title ?? copy.title}</h1>
      {shownBody ? <div className={styles.body}>{shownBody}</div> : null}
      <div className={styles.action}>{action ?? defaultAction[kind]}</div>
    </section>
  );
}

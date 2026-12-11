import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { FullState, LinkButton, PageContainer } from '@/shared/ui';

/**
 * CM-02 404 — 경로 없음. "찾는 페이지가 없어요." + [홈으로] (E-53, M-12).
 * 화면 안 리소스 없음(E-53 "찾는 내용이 없어요." · "삭제됐을 수 있어요." + [뒤로])은 FullState kind="notFound" 기본값이 맡는다.
 */
export function NotFoundContent() {
  useDocumentTitle('페이지를 찾을 수 없음');
  return (
    <FullState
      kind="notFound"
      title="찾는 페이지가 없어요."
      body={null}
      action={
        <LinkButton to={paths.home()} variant="outline">
          홈으로
        </LinkButton>
      }
    />
  );
}

/**
 * 미지 경로(`*`) 404. 로그인이면 AppLayout 본문 폭(PageContainer) 안에 그린다.
 * 비로그인(BareLayout, UnknownRouteLayout)은 PageContainer 없이 그린다 — 위 여백(32 · 24)이 Bare 본문 여백 위에 더해지지 않아
 * 아이콘 높이가 로그인 실패 화면과 같다 (QA 2-6, design-a visual 3-3절).
 */
export default function NotFoundPage() {
  const { status } = useSession();
  if (status !== 'ACTIVE') return <NotFoundContent />;
  return (
    <PageContainer>
      <NotFoundContent />
    </PageContainer>
  );
}

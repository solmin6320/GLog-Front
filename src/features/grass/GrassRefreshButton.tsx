import { GRASS_REFRESH_COPY } from '@/domain/grassRefresh';
import { Button, VisuallyHidden } from '@/shared/ui';
import { useGrassRefresh } from './useGrassRefresh';

/**
 * 잔디 [새로고침] — 홈 ② 기준 시각 아랫줄 · 내 프로필 ④ 머리 기준 시각 뒤 (시각규격 14절 V1, 흐름문구 27-3).
 * outline · xs · refresh 아이콘. 처리 중에는 disabled + aria-busy(바로), 글자 그대로 아이콘만 돈다(loadingStyle 'spin', V4).
 * 화면 읽기 이름 '새로고침, 잔디를 다시 불러와요' — aria-label 대신 숨김 글자.
 * 보이는 조건(본인 · E-08 아님)은 놓는 화면이 정한다(27-2).
 */
export function GrassRefreshButton() {
  const refresh = useGrassRefresh();
  return (
    <Button
      variant="outline"
      size="xs"
      icon="refresh"
      loading={refresh.pending}
      loadingStyle="spin"
      onClick={() => void refresh.run()}
    >
      {GRASS_REFRESH_COPY.label}
      <VisuallyHidden>{GRASS_REFRESH_COPY.srSuffix}</VisuallyHidden>
    </Button>
  );
}

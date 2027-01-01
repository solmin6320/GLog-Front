import { useCallback, useLayoutEffect, useRef } from 'react';
import { Button } from '../Button';
import { focusNextRow, listEndBefore, type ListEnd } from './newRow';
import styles from './LoadMore.module.css';

/**
 * 목록 끝 (E-57). 오류 → "불러오지 못했어요." + [다시 시도] · 더 있음 → [더 보기] · 끝 → endText ?? '여기까지예요.'
 * endText가 null이면 끝에서 아무것도 그리지 않는다.
 * 누른 버튼이 사라지면 초점을 새로 나온 첫 줄로 옮긴다(흐름문구 38-6). 그러려면 목록 바로 뒤에 두고, 끝나도 떼지 말고 hasMore만 끈다.
 */
export function LoadMore({
  hasMore,
  loading,
  error,
  onLoadMore,
  endText,
}: {
  hasMore: boolean;
  loading: boolean;
  error?: boolean;
  onLoadMore: () => void;
  endText?: string | null;
}) {
  const shown = hasMore || !!error;
  const before = useRef<ListEnd | null>(null);
  const lost = useRef(false);
  const onLost = useCallback(() => {
    lost.current = true;
  }, []);
  // 버튼이 빠지고 새 줄이 들어온 다음
  useLayoutEffect(() => {
    if (shown || !lost.current) return;
    lost.current = false;
    if (before.current) focusNextRow(before.current);
    before.current = null;
  }, [shown]);

  if (shown) {
    return (
      <MoreButton
        error={!!error}
        loading={loading}
        onPress={(el) => {
          before.current = listEndBefore(el);
          onLoadMore();
        }}
        onLost={onLost}
      />
    );
  }
  if (endText === null) return <></>;
  return <p className={styles.end}>{endText ?? '여기까지예요.'}</p>;
}

/** [더 보기]와 [다시 시도]는 같은 button이다 — 실패하거나 다시 눌러도 초점이 그대로 있다. onLost: 초점을 가진 채 사라질 때 */
function MoreButton({ error, loading, onPress, onLost }: { error: boolean; loading: boolean; onPress: (el: HTMLElement) => void; onLost: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  // DOM에서 빠지기 직전에 본다. 그사이 다른 곳으로 옮긴 초점은 빼앗지 않는다
  useLayoutEffect(() => {
    const el = wrap.current;
    return () => {
      if (el?.contains(document.activeElement)) onLost();
    };
  }, [onLost]);
  return (
    <div ref={wrap} className={styles.wrap}>
      {error ? (
        <p className={styles.error} role="alert">
          불러오지 못했어요.
        </p>
      ) : null}
      <Button
        variant="outline"
        size={error ? 'sm' : 'md'}
        icon={error ? 'refresh' : undefined}
        loading={loading}
        onClick={() => {
          if (wrap.current) onPress(wrap.current);
        }}
      >
        {error ? '다시 시도' : '더 보기'}
      </Button>
    </div>
  );
}

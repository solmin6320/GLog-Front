import { useState } from 'react';
import { Button } from '@/shared/ui';
import type { MoreState } from '../thread';
import { useHandOver } from '../useHandOver';
import s from './chat.module.css';

/** 목록 끝의 [… 더 보기] · 불러오지 못함 (흐름문구 49-7 · 49-15). 초점이 있던 버튼이 사라지면 onGone */
export function MoreButton({ state, label, onLoad, onGone }: { state: Exclude<MoreState, 'end'>; label: string; onLoad: () => void; onGone: () => void }) {
  const ref = useHandOver<HTMLDivElement>(onGone);
  // [다시 시도]를 누른 뒤에도 답이 올 때까지 그 버튼이 처리 중이다
  const [retrying, setRetrying] = useState(false);
  if (retrying && state === 'more') setRetrying(false);
  const failed = state === 'failed' || (retrying && state === 'loading');
  return (
    <div ref={ref} className={s.olderRow}>
      {failed ? <span role="alert">불러오지 못했어요.</span> : null}
      <Button
        variant="outline"
        size="sm"
        icon={failed ? 'refresh' : undefined}
        loading={state === 'loading'}
        onClick={() => {
          setRetrying(failed);
          onLoad();
        }}
      >
        {failed ? '다시 시도' : label}
      </Button>
    </div>
  );
}

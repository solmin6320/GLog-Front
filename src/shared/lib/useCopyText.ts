import { useCallback } from 'react';
import { MSG } from '@/domain/messages';
import { useToast } from '@/shared/ui';

/** 클립보드에 보통 글자로 복사 + 토스트 "복사했어요." — 초대코드(TM-02 ⑤ · TM-06 ①) · [글 복사](흐름문구 43-14 ⑤) */
export function useCopyText(): (text: string) => Promise<void> {
  const toast = useToast();
  return useCallback(
    async (text: string) => {
      try {
        if (!navigator.clipboard) throw new Error('clipboard unavailable');
        await navigator.clipboard.writeText(text);
        toast.success(MSG.copied);
      } catch {
        toast.error(MSG.copyFailed);
      }
    },
    [toast],
  );
}

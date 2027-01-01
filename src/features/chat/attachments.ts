/**
 * 메시지의 사진과 파일을 보고 내려받기 (흐름문구 49-22). 보는 주소는 1시간이라 오래되면 그 메시지를 다시 물어 새 주소를 받는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isUrlOld } from '@/domain/chatFiles';
import type { ChatAttachment, ChatMessage } from '@/domain/chatMessages';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { isFileReady } from '@/shared/api/chatStorage';
import { useToast } from '@/shared/ui';
import type { TeamChatApi } from './hooks';

type Renew = TeamChatApi['renewFiles'];

/**
 * 같은 탭에서 연다. downloadUrl은 저장소가 '내려받기'(Content-Disposition: attachment)로 주므로 보던 화면은 그대로이고, 새 탭과 달리 팝업으로 막히지 않는다.
 * 저장소의 오류 글이 화면을 덮지 않게 주소가 살아 있는지 먼저 본다(isFileReady)
 */
function openDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noreferrer';
  a.click();
}

/** 사진과 파일 내려받기. busy에 있는 첨부는 처리 중이다. 사진의 url은 화면을 덮으므로 downloadUrl만 연다 */
export function useFileDownload(renew: Renew): { busy: ReadonlySet<string>; download(message: ChatMessage, file: ChatAttachment): Promise<void> } {
  const toast = useToast();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const working = useRef(new Set<string>());

  const download = useCallback(
    async (message: ChatMessage, file: ChatAttachment) => {
      if (working.current.has(file.id)) return;
      working.current.add(file.id);
      setBusy(new Set(working.current));
      try {
        let now: ChatAttachment | undefined = file;
        if (isUrlOld(file, Date.now())) {
          const renewed = await renew(message);
          // 그새 지워졌다 — 말하고 목록에서 뺀 뒤다
          if (!renewed) return;
          now = renewed.attachments.find((a) => a.id === file.id);
        }
        if (now && (await isFileReady(now.downloadUrl))) openDownload(now.downloadUrl);
        else toast.error(CHAT_FILE_MSG.downloadFailed(file.kind));
      } catch {
        toast.error(CHAT_FILE_MSG.downloadFailed(file.kind));
      } finally {
        working.current.delete(file.id);
        setBusy(new Set(working.current));
      }
    },
    [renew, toast],
  );
  return { busy, download };
}

export type ChatImage = {
  src: string;
  /** failed = '사진을 불러오지 못했어요.' + [다시 시도], renewing = 새 주소를 받는 중 */
  state: 'shown' | 'renewing' | 'failed';
  /** <img>의 onError */
  onError(): void;
  /** [다시 시도] */
  retry(): void;
};

/** 메시지의 사진 한 장. 깨지면 새 주소를 받아 다시 그린다 — 저절로는 한 번만 */
export function useChatImage(message: ChatMessage, image: ChatAttachment, renew: Renew): ChatImage {
  const [state, setState] = useState<ChatImage['state']>('shown');
  const tried = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const ask = async (auto: boolean) => {
    setState('renewing');
    const ok = await renew(message, auto).then(
      (m) => m !== null,
      () => false,
    );
    if (mounted.current) setState(ok ? 'shown' : 'failed');
  };
  return {
    src: image.url,
    state,
    onError() {
      if (state !== 'shown') return;
      if (tried.current) return setState('failed');
      tried.current = true;
      void ask(true);
    },
    retry() {
      if (state === 'failed') void ask(false);
    },
  };
}

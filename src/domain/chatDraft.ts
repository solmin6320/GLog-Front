/**
 * 쓰던 글과 돌려놓기 (흐름문구 49-8 '글을 입력칸으로 돌려놓기'). 보내지 못한 글을 입력칸의 글과 합치고, clientId를 다시 쓸지 정한다.
 */
import { isBlankText } from '@/shared/lib/inputText';
import { normalizeMessage } from './chatText';

/** 돌려놓은 글이 혼자일 때만 있다 — 고치지 않고 다시 보내면 같은 clientId를 쓴다 */
export type Resend = { clientId: string; content: string };
export type Draft = { text: string; resend: Resend | null };

export const EMPTY_DRAFT: Draft = { text: '', resend: null };

const GAP = '\n\n';

/**
 * 보내지 못한 글(보낸 차례)을 앞에, 쓰던 글을 뒤에 둔다. 사이는 빈 줄 하나.
 * inserted = 쓰던 글 앞에 들어간 길이. 커서를 이만큼 옮기면 쓰던 자리다
 */
export function restoreToDraft(draft: Draft, unsent: readonly Resend[]): { draft: Draft; alone: boolean; inserted: number } {
  const restored = unsent.map((u) => u.content).join(GAP);
  const writing = !isBlankText(draft.text);
  const alone = unsent.length === 1 && !writing;
  return {
    draft: { text: writing ? `${restored}${GAP}${draft.text}` : restored, resend: alone ? unsent[0]! : null },
    alone,
    inserted: restored.length + (writing ? GAP.length : 0),
  };
}

/** 지금 칸의 글이 돌려놓은 그대로인가. 앞뒤 빈 칸 글자를 지운 값으로 견준다 */
const untouched = (draft: Draft) => draft.resend !== null && normalizeMessage(draft.text) === draft.resend.content;

/** 보낼 clientId — 고친 글을 같은 값으로 보내면 서버가 고치기 전 메시지를 돌려준다 */
export const clientIdFor = (draft: Draft, newId: () => string): string => (untouched(draft) ? draft.resend!.clientId : newId());

/** 돌려놓은 뒤에 그 메시지가 목록에 나타났다 — 그대로면 칸을 비우고, 고쳤으면 글은 두고 옛 clientId만 잊는다 */
export function settleDraft(draft: Draft, clientId: string): Draft {
  if (draft.resend?.clientId !== clientId) return draft;
  return untouched(draft) ? EMPTY_DRAFT : { ...draft, resend: null };
}

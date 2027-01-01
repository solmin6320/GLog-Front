/**
 * 쓰던 글과 돌려놓기 (흐름문구 49-8 '글을 입력칸으로 돌려놓기'). 보내지 못한 글을 입력칸의 글과 합치고, clientId를 다시 쓸지 정한다.
 */
import { isBlankText } from '@/shared/lib/inputText';
import { normalizeMessage } from './chatText';

/** 돌려놓은 글이 혼자일 때만 있다 — 고치지 않고 다시 보내면 같은 clientId를 쓴다. files = 함께 보낸 첨부의 id */
export type Resend = { clientId: string; content: string; files: readonly string[] };
export type Draft = { text: string; resend: Resend | null };

export const EMPTY_DRAFT: Draft = { text: '', resend: null };

const GAP = '\n\n';

/**
 * 보내지 못한 글(보낸 차례)을 앞에, 쓰던 글을 뒤에 둔다. 사이는 빈 줄 하나. 사진이나 파일만 보낸 것에는 글이 없다.
 * attached = 새로 쓰던 칸에 붙인 것이 있다
 * inserted = 쓰던 글 앞에 들어간 길이. 커서를 이만큼 옮기면 쓰던 자리다
 */
export function restoreToDraft(draft: Draft, unsent: readonly Resend[], attached = false): { draft: Draft; alone: boolean; inserted: number } {
  const restored = unsent.flatMap((u) => u.content || []).join(GAP);
  const writing = !isBlankText(draft.text);
  const alone = unsent.length === 1 && !writing && !attached;
  const front = restored && writing ? `${restored}${GAP}` : restored;
  return { draft: { text: writing ? `${front}${draft.text}` : front, resend: alone ? unsent[0]! : null }, alone, inserted: front.length };
}

const sameFiles = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** 지금 칸의 글과 붙인 것이 돌려놓은 그대로인가. 글은 앞뒤 빈 칸 글자를 지운 값으로 견준다 */
const untouched = (draft: Draft, files: readonly string[]) => draft.resend !== null && normalizeMessage(draft.text) === draft.resend.content && sameFiles(files, draft.resend.files);

/** 보낼 clientId — 고친 글이나 바꾼 첨부를 같은 값으로 보내면 서버가 고치기 전 메시지를 돌려준다. files = 지금 붙인 첨부의 id */
export const clientIdFor = (draft: Draft, files: readonly string[], newId: () => string): string => (untouched(draft, files) ? draft.resend!.clientId : newId());

/** 돌려놓은 뒤에 그 메시지가 목록에 나타났다 — 그대로면 칸을 비우고, 고쳤으면 글은 두고 옛 clientId만 잊는다 */
export function settleDraft(draft: Draft, files: readonly string[], clientId: string): Draft {
  if (draft.resend?.clientId !== clientId) return draft;
  return untouched(draft, files) ? EMPTY_DRAFT : { ...draft, resend: null };
}

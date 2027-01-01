/**
 * 사진과 파일의 규칙 (흐름문구 49-20 ~ 49-22). 크기는 서버와 같이 센다(1MB = 1,048,576바이트).
 * 실행 파일은 서버가 가른다 — 확장자 목록을 여기 두지 않는다.
 */
import type { ChatAttachment } from './chatMessages';
import { CHAT_FILE } from './chatRules';
import { CHAT_FILE_MSG, type ChatNotice } from './messages';

const MB = 1024 * 1024;
const IMAGE_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/** 브라우저가 알려 준 형식으로 가른다. heic · svg는 파일이다 */
export const fileKindOf = (contentType: string): ChatAttachment['kind'] => (IMAGE_TYPES.has(contentType) ? 'IMAGE' : 'FILE');

type Sized = { type: string; size: number };
/** 고른 것. folders = 함께 놓은 폴더의 수 */
export type Picked<F extends Sized = File> = { files: readonly F[]; folders: number };

/** 이 파일을 붙이지 않는 까닭. 없으면 null */
function refusalOf(f: Sized): string | null {
  if (f.size === 0) return CHAT_FILE_MSG.empty;
  if (fileKindOf(f.type) === 'IMAGE') return f.size > CHAT_FILE.imageMax ? CHAT_FILE_MSG.imageTooBig : null;
  return f.size > CHAT_FILE.fileMax ? CHAT_FILE_MSG.fileTooBig : null;
}

/** 되는 것만 앞에서부터 붙이고, 안 되는 것은 말 하나로 알린다. have = 이미 붙인 수 */
export function pickAttachable<F extends Sized>({ files, folders }: Picked<F>, have: number): { take: F[]; notice: ChatNotice | null } {
  const take: F[] = [];
  const reasons = new Set<string>(folders > 0 ? [CHAT_FILE_MSG.folder] : []);
  let refused = folders;
  for (const f of files) {
    const reason = refusalOf(f) ?? (have + take.length >= CHAT_FILE.max ? CHAT_FILE_MSG.tooMany : null);
    if (reason === null) {
      take.push(f);
      continue;
    }
    refused += 1;
    reasons.add(reason);
  }
  const [only] = reasons;
  if (only === undefined) return { take, notice: null };
  if (reasons.size > 1) return { take, notice: { tone: 'error', text: CHAT_FILE_MSG.someRefused(refused) } };
  return { take, notice: { tone: only === CHAT_FILE_MSG.tooMany ? 'info' : 'error', text: only } };
}

/** '820KB' · '1.2MB'. 1KB가 안 되는 것도 1KB로 쓴다 */
export function formatFileSize(bytes: number): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  return kb < 1024 ? `${kb}KB` : `${(bytes / MB).toFixed(1)}MB`;
}

const dotOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  // '.gitignore'는 이름이고, '끝.'에는 확장자가 없다
  return dot > 0 && dot < name.length - 1 ? dot : name.length;
};

/** 종류 칸의 글자. 확장자가 없거나 다섯 글자부터는 null — 파일 아이콘을 쓴다(시각규격 37절 15항) */
export function fileTypeLabel(name: string): string | null {
  const ext = Array.from(name.slice(dotOf(name) + 1));
  return ext.length >= 1 && ext.length <= 4 ? ext.join('').toUpperCase() : null;
}

/**
 * 좁은 자리에서 가운데를 줄이는 이름. head만 말줄임하고 tail(끝 두 글자와 확장자)은 늘 보인다(시각규격 37절 15항).
 * 읽기 이름에는 줄이지 않은 이름을 쓴다
 */
export function splitFileName(name: string): { head: string; tail: string } {
  const dot = dotOf(name);
  const stem = Array.from(name.slice(0, dot));
  return { head: stem.slice(0, -2).join(''), tail: stem.slice(-2).join('') + name.slice(dot) };
}

/** 사진 둘 이상이면 번호를 붙인다. n은 1부터 */
export const photoLabel = (nickname: string, n: number, total: number): string => `${nickname}님이 보낸 사진${total > 1 ? ` ${n}` : ''}`;

/** 새 메시지를 읽어 줄 때 본문 뒤에 붙는 말 — '사진 2장 파일 1개'. 없으면 '' */
export function spokenFiles(attachments: readonly Pick<ChatAttachment, 'kind'>[]): string {
  const photos = attachments.filter((a) => a.kind === 'IMAGE').length;
  const files = attachments.length - photos;
  return [photos > 0 ? `사진 ${photos}장` : '', files > 0 ? `파일 ${files}개` : ''].filter(Boolean).join(' ');
}

/** 받은 지 오래됐다 — 누를 때 먼저 새 주소를 받는다 */
export const isUrlOld = (a: Pick<ChatAttachment, 'receivedAt'>, now: number): boolean => now - a.receivedAt > CHAT_FILE.urlFreshMs;

/**
 * 채팅 글자 규칙 (흐름문구 49-5 · 49-8 · 49-12). 서버 `ChatMessageService.normalizeContent` · `ChatChannelService.normalizeName`과 같게 센다.
 */
import { codePointLength, trimBlank } from '@/shared/lib/inputText';
import { CHAT } from './chatRules';

/** 서버 `InputRules.hasControlChar`: U+0000~U+001F · U+007F~U+009F. 메시지에서는 줄바꿈(LF · CR)과 탭만 남긴다 */
const isDroppedControl = (code: number) => (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || (code >= 0x7f && code <= 0x9f);

function dropControls(raw: string): string {
  let out = '';
  for (const ch of raw) if (!isDroppedControl(ch.codePointAt(0)!)) out += ch;
  return out;
}

/** 서버에 보낼 모양 — 제어 문자를 지운 뒤 앞뒤 빈 칸 글자를 지운다. 견줄 때도 이 값을 쓴다 */
export const normalizeMessage = (raw: string): string => trimBlank(dropControls(raw));

/** 서버가 세는 글자 수. 이모지 하나가 1자, 앞뒤 빈 칸 글자는 뺀다 */
export const messageLength = (raw: string): number => codePointLength(normalizeMessage(raw));

export type MessageCheck = 'ok' | 'empty' | 'tooLong';
/** files = 함께 붙인 사진과 파일의 수. 있으면 글이 없어도 된다(49-21) */
export function checkMessage(raw: string, files = 0): MessageCheck {
  const n = messageLength(raw);
  if (n === 0) return files > 0 ? 'ok' : 'empty';
  return n > CHAT.messageMax ? 'tooLong' : 'ok';
}

/** '3,812/4,000' — 3800자부터 보인다. 그 전에는 null */
export function messageCounter(raw: string): string | null {
  // 코드포인트 수는 UTF-16 길이를 넘지 않는다 — 짧은 글은 세지 않고 끝낸다
  if (raw.length < CHAT.counterFrom) return null;
  const n = messageLength(raw);
  return n < CHAT.counterFrom ? null : `${n.toLocaleString('en-US')}/${CHAT.messageMax.toLocaleString('en-US')}`;
}

/** 채널 이름을 보내기 전에 본다. 문구는 domain/messages의 CHAT_CHANNEL_ERRORS */
export function checkChannelName(raw: string): MessageCheck {
  const n = codePointLength(trimBlank(raw));
  if (n === 0) return 'empty';
  return n > CHAT.channelNameMax ? 'tooLong' : 'ok';
}

/* ---------- 주소 링크 (49-5) ---------- */

export type TextPart = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string };

const URL_RE = /https?:\/\/[^\s<>"]+/gi;
/** 주소 끝에서 빼는 글자: 마침표 · 쉼표 · 닫는 괄호 */
const URL_TAIL_RE = /[.,)\]}〉》」』】）]+$/u;
const WORD_RE = /[A-Za-z0-9]/;

function hrefOf(url: string): string | null {
  try {
    const { protocol, hostname, href } = new URL(url);
    return (protocol === 'http:' || protocol === 'https:') && hostname ? href : null;
  } catch {
    return null;
  }
}

/** 본문을 보통 글자와 주소로 나눈다. `http://` · `https://`만 주소다. 글자는 하나도 바꾸지 않는다 */
export function splitLinks(content: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  const pushText = (to: number) => {
    if (to > from) parts.push({ kind: 'text', text: content.slice(from, to) });
  };
  for (const m of content.matchAll(URL_RE)) {
    // 낱말 중간의 것('xhttp://…')은 주소가 아니다
    if (m.index > 0 && WORD_RE.test(content.charAt(m.index - 1))) continue;
    const text = m[0].replace(URL_TAIL_RE, '');
    const href = hrefOf(text);
    if (!href) continue;
    pushText(m.index);
    parts.push({ kind: 'link', text, href });
    from = m.index + text.length;
  }
  pushText(content.length);
  return parts;
}

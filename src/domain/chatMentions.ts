/**
 * 나를 부르기 (흐름문구 49-16). 본문에서 부른 글자를 찾는 규칙은 백엔드 `ChatMentions`와 같다 — 다르면 알림이 간 글과 강조한 글이 어긋난다.
 */
import type { ChatMessage, ChatPerson } from './chatMessages';
import { splitLinks, type TextPart } from './chatText';

/** at = 남을 부른 글자와 내가 쓴 @전체, me = 나를 부른 글자와 남이 쓴 @전체 */
export type BodyPart = TextPart | { kind: 'at' | 'me'; text: string };

const LOGIN_RE = /(?<![A-Za-z0-9_.-])@([A-Za-z0-9][A-Za-z0-9-]{0,38})(?![A-Za-z0-9-])/g;
const ALL_KO_RE = /(?<![A-Za-z0-9_.-])@전체(?=$|[\p{White_Space}\p{P}])/gu;
const ALL_END_RE = /^(?:$|[\p{White_Space}\p{P}])/u;

type Called = { from: number; to: number; kind: 'at' | 'me' };

/** 강조할 자리. 부른 사람으로 저장된 이(mentions · mentionAll)만이고, 없는 아이디와 내가 나를 부른 것은 보통 글자다 */
function findCalled({ content, mentions, mentionAll, author }: ChatMessage, me: string): Called[] {
  const mine = author?.id === me;
  const people = new Map(mentions.map((p) => [p.githubLogin.toLowerCase(), p.id]));
  const found: Called[] = [];
  const everyone = (from: number, to: number) => {
    if (mentionAll) found.push({ from, to, kind: mine ? 'at' : 'me' });
  };
  for (const m of content.matchAll(ALL_KO_RE)) everyone(m.index, m.index + m[0].length);
  for (const m of content.matchAll(LOGIN_RE)) {
    const to = m.index + m[0].length;
    const login = m[1]!.toLowerCase();
    if (login === 'all') {
      if (ALL_END_RE.test(content.slice(to, to + 2))) everyone(m.index, to);
      continue;
    }
    const id = people.get(login);
    if (id === undefined || (mine && id === me)) continue;
    found.push({ from: m.index, to, kind: id === me ? 'me' : 'at' });
  }
  return found.sort((a, b) => a.from - b.from);
}

/** 본문을 보통 글자 · 주소 · 부른 글자로 나눈다. 글자는 하나도 바꾸지 않는다. 주소 안의 @는 주소다 */
export function splitBody(message: ChatMessage, me: string): BodyPart[] {
  const links = splitLinks(message.content);
  if (!message.mentionAll && !message.mentions.length) return links;
  const called = findCalled(message, me);
  const parts: BodyPart[] = [];
  let at = 0;
  for (const part of links) {
    const end = at + part.text.length;
    if (part.kind === 'link') parts.push(part);
    else {
      let from = at;
      const pushText = (to: number) => {
        if (to > from) parts.push({ kind: 'text', text: message.content.slice(from, to) });
      };
      for (const c of called) {
        if (c.from < at || c.to > end) continue;
        pushText(c.from);
        parts.push({ kind: c.kind, text: message.content.slice(c.from, c.to) });
        from = c.to;
      }
      pushText(end);
    }
    at = end;
  }
  return parts;
}

/* ---------- 팀원 고르기 ---------- */

/** 커서 앞에서 치고 있는 '@…'. from = @의 자리. 앞이 영문 · 숫자 · _ · . · -면(이메일) 아니다 */
export function mentionBefore(text: string, caret: number): { from: number; query: string } | null {
  const m = /(?<![A-Za-z0-9_.-])@([^\s@]{0,39})$/u.exec(text.slice(0, caret));
  return m ? { from: m.index, query: m[1]! } : null;
}

export type MentionOption = { kind: 'all' } | { kind: 'person'; person: ChatPerson };

/** 목록에 보일 줄. 맨 위는 '전체', 나는 없다. 닉네임과 아이디로 찾는다. 맞는 것이 없으면 비어 있다 */
export function mentionOptions(members: readonly ChatPerson[], query: string, me: string): MentionOption[] {
  const q = query.toLowerCase();
  const people = members.filter((p) => p.id !== me && (p.nickname.toLowerCase().includes(q) || p.githubLogin.toLowerCase().includes(q)));
  return [...('전체'.startsWith(q) || 'all'.startsWith(q) ? [{ kind: 'all' } as const] : []), ...people.map((person) => ({ kind: 'person', person }) as const)];
}

/** 고르면 넣는 글자 — '@아이디 ' · '@전체 ' */
export const mentionText = (o: MentionOption): string => `@${o.kind === 'all' ? '전체' : o.person.githubLogin} `;

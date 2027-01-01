import { photoLabel } from '@/domain/chatFiles';
import type { ChatAttachment, ChatMessage } from '@/domain/chatMessages';

/** 메시지 작성자의 이름. 이슈 소식은 레포 이름(49-23), 탈퇴 등으로 모르면 '알 수 없는 회원' (흐름문구 49-5) */
export const nameOf = (m: ChatMessage): string => m.bot?.repo ?? m.author?.nickname ?? '알 수 없는 회원';

/** 숫자 옆에 읽기만 하는 설명 (49-13). 0이면 없다 */
export const unreadText = (n: number): string | undefined => (n > 0 ? `안 읽은 메시지 ${n}개` : undefined);

/** 누구의 메시지인지 — '내' · '{닉네임}님의' · '이슈 소식' · '알 수 없는 회원의' */
export const whose = (m: ChatMessage, me: string): string => (m.bot ? '이슈 소식' : m.author?.id === me ? '내' : m.author ? `${m.author.nickname}님의` : `${nameOf(m)}의`);

/** 메시지의 사진, 붙인 차례 */
export const photosOf = (m: ChatMessage): ChatAttachment[] => m.attachments.filter((a) => a.kind === 'IMAGE');

/** 사진의 이름 (49-22). n은 1부터 */
export const photoName = (m: ChatMessage, n: number, total: number): string => (m.author ? photoLabel(m.author.nickname, n, total) : `${nameOf(m)}이 보낸 사진${total > 1 ? ` ${n}` : ''}`);

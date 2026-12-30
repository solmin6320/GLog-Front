import type { ChatMessage } from '@/domain/chatMessages';

/** 메시지 작성자의 이름. 탈퇴 등으로 모르면 '알 수 없는 회원' (흐름문구 49-5) */
export const nameOf = (m: ChatMessage): string => m.author?.nickname ?? '알 수 없는 회원';

/** 숫자 옆에 읽기만 하는 설명 (49-13). 0이면 없다 */
export const unreadText = (n: number): string | undefined => (n > 0 ? `안 읽은 메시지 ${n}개` : undefined);

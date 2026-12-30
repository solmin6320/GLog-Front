/**
 * 쓰는 중에 로그인이 풀리거나 정지됐을 때의 글자 (흐름문구 43-14 ⑥). 글 · 댓글 · 공지 · 채팅 메시지가 같은 글자를 쓴다.
 */

/** expired = 로그인이 풀림(만료 · 다른 탭에서 로그아웃), other = 다른 회원으로 로그인됨, suspended = 이용 정지 */
export type HoldReason = 'expired' | 'other' | 'suspended';

export const WRITE_HOLD_COPY: Record<HoldReason, { toast: string; box: readonly string[] }> = {
  expired: {
    toast: '로그인이 풀렸어요. 쓴 글은 그대로 있어요.',
    box: ['로그인이 풀렸어요.', '새 탭에서 로그인하고 돌아오면 이어서 쓸 수 있어요.'],
  },
  other: {
    toast: '다른 계정으로 로그인돼 있어요. 쓴 글은 복사해 둘 수 있어요.',
    box: ['다른 계정으로 로그인돼 있어요.', '쓴 글은 저장할 수 없으니 필요하면 복사해 두세요.'],
  },
  suspended: {
    toast: '이용이 정지된 계정이에요. 쓴 글은 복사해 둘 수 있어요.',
    box: ['이용이 정지된 계정이에요.', '쓴 글은 저장할 수 없으니 필요하면 복사해 두세요.'],
  },
};

/** 같은 회원으로 다시 로그인하고 돌아옴 — 저절로 등록하지 않는다 */
export const WRITE_RESUMED = '다시 로그인했어요. 이어서 쓸 수 있어요.';

export const WRITE_HOLD_BUTTON = { login: '로그인', copy: '글 복사', suspension: '정지 안내 보기' } as const;

/** 떠나기 확인창 (E-26) — 글 · 공지는 지금 있는 창, 댓글 · 채팅 메시지(49-11)는 [정지 안내 보기]에서만 */
export const LEAVE_COPY = {
  post: { title: '쓰던 글이 사라져요. 나갈까요?' },
  notice: { title: '쓰던 공지가 사라져요. 나갈까요?', body: '저장하지 않은 내용은 남지 않아요.' },
  comment: { title: '쓰던 댓글이 사라져요. 나갈까요?' },
  message: { title: '쓰던 메시지가 사라져요. 나갈까요?' },
  stay: '계속 쓰기',
  leave: '나가기',
} as const;

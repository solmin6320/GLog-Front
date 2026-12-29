/** 마지막에 본 채널 — 이 브라우저에 회원 · 팀마다 기억한다(흐름문구 49-3). 저장소를 쓸 수 없으면 기억하지 않는다 */
const keyOf = (memberId: string, teamId: string) => `glog.chat.last.${memberId}.${teamId}`;

export function readLastChannel(memberId: string, teamId: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(memberId, teamId));
  } catch {
    return null;
  }
}

export function rememberChannel(memberId: string, teamId: string, channelId: string): void {
  try {
    window.localStorage.setItem(keyOf(memberId, teamId), channelId);
  } catch {
    // 기억하지 못하면 다음에 맨 위 채널이 열린다
  }
}

import { GuardState } from './GuardState';

/**
 * 팀원이 아닌 사람이 팀 채팅 주소로 왔을 때 (흐름문구 49-3). 비공개 팀은 TeamScope가, 공개 팀과 관리자(viewerRole null)는 채팅 화면이 그린다 —
 * 두 경우의 화면이 같아야 해서 하나를 쓴다. 보던 중에 팀을 떠난 것은 이 화면이 아니다(49-10).
 */
export function TeamChatMembersOnly() {
  return <GuardState kind="forbidden" body="팀 채팅은 팀원만 볼 수 있어요." />;
}

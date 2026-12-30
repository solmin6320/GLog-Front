import { useState } from 'react';
import { TeamChatMembersOnly, useTeamScope } from '@/guards';
import { ChatScreen } from '../components/ChatScreen';

/** CT-01 팀 채팅 — `/teams/:teamId/chat`과 `/teams/:teamId/chat/:channelId` (흐름문구 49-3) */
export default function TeamChatPage() {
  const { team } = useTeamScope();
  const isMember = team.viewerRole !== null;
  // 공개 팀의 회원 · 관리자는 TeamScope를 통과한다. 보던 중에 팀원이 아니게 된 것은 여기서 가르지 않는다(49-10 '팀을 떠남')
  const [entered, setEntered] = useState(isMember);
  if (isMember && !entered) setEntered(true);
  return entered || isMember ? <ChatScreen /> : <TeamChatMembersOnly />;
}

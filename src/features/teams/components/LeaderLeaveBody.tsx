import { Sentences } from '@/features/Sentences';
import type { NextLeader } from '@/guards';
import { Avatar } from '@/shared/ui';
import { TEAM_COPY } from '../lib';
import m from './Manage.module.css';

/**
 * 팀장 [팀 나가기] 확인창 본문 (글자는 흐름문구 30-4, 사람 상자는 시각규격 17절 4항).
 * 팀원 본문 앞에 이어받을 사람을 더한 것이다. 상자에 링크를 두지 않는다 — 확인창 안에 누를 것을 늘리지 않는다.
 */
export function LeaderLeaveBody({ nextLeader }: { nextLeader: NextLeader }) {
  return (
    <>
      <p>
        <Sentences items={[TEAM_COPY.leaveTakeover(nextLeader.nickname)]} />
      </p>
      <div className={m.nextLeader}>
        <Avatar name={nextLeader.nickname} imageUrl={nextLeader.profileImageUrl} size={40} />
        <div className={m.nextLeaderText}>
          <p className={m.nextLeaderName}>{nextLeader.nickname}</p>
          <p className={m.nextLeaderLogin}>@{nextLeader.githubLogin}</p>
        </div>
      </div>
      <p className={m.leaveNote}>
        <Sentences items={TEAM_COPY.leaveNote} />
      </p>
    </>
  );
}

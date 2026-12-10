import { Link } from 'react-router';
import { paths } from '@/shared/lib/paths';
import { LinkButton } from '@/shared/ui';
import { teamLostLines, type LiveLike } from '../lib';
import s from './Teamless.module.css';

/**
 * 팀 미소속 안내 (화면설계서 5-2-7) — 이번 주 내내 팀이 없는 회원(조합 C). 홈 ⑨ 카드와 주간 활동 ④ '이번 주 판정' 카드가 같은 글자 · 같은 순서를 쓴다
 * (QA 2026-12-05 2-1 · C6, 동일성 ①). 한 곳을 고치면 두 화면이 함께 바뀐다.
 */
export const TEAMLESS_COPY = {
  title: '팀에 참가해야 판정이 시작돼요',
  body: ['기록글은 지금도 쓸 수 있어요.', '처음 팀에 들어간 주는 판정하지 않아요.'],
  write: '기록글 쓰기',
} as const;

/** 팀 잃음 본문 (홈 카드 · 주간 활동 ④ 공용) */
export function TeamLostBody({ live, className }: { live: LiveLike; className?: string }) {
  return (
    <div className={className ? `${s.body} ${className}` : s.body}>
      {teamLostLines(live).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/** 두 줄 안내. 첫 줄("지금도 쓸 수 있어요") 바로 뒤에 글쓰기로 가는 글자 링크 */
export function TeamlessBody({ className }: { className?: string }) {
  return (
    <div className={className ? `${s.body} ${className}` : s.body}>
      {TEAMLESS_COPY.body.map((line, i) => (
        <p key={line}>
          {line}
          {i === 0 ? (
            <>
              {' '}
              <Link to={paths.postNew()} className={s.link}>
                {TEAMLESS_COPY.write}
              </Link>
            </>
          ) : null}
        </p>
      ))}
    </div>
  );
}

/** [팀 만들기] [팀 참가] — 안내 화면 버튼이라 둘 다 테두리 (design-a Q-1 · A, 사용자 결정 2026-12-05) */
export function TeamlessActions() {
  return (
    <>
      <LinkButton to={paths.teamNew()} variant="outline" icon="plus">
        팀 만들기
      </LinkButton>
      <LinkButton to={paths.teamJoin()} variant="outline">
        팀 참가
      </LinkButton>
    </>
  );
}

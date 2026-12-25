import { paths } from '@/shared/lib/paths';
import { Foot, LinkButton } from '@/shared/ui';
import { teamLostLines, type LiveLike } from '../lib';
import s from './Teamless.module.css';

/**
 * 팀 미소속 안내 (화면설계서 5-2-7) — 이번 주 내내 팀이 없는 회원(조합 C). 홈 ⑨ 카드와 주간 활동 ④ '이번 주 판정' 카드가 같은 글자 · 같은 순서를 쓴다
 * (QA 2026-12-05 2-1 · C6, 동일성 ①). 한 곳을 고치면 두 화면이 함께 바뀐다.
 * 글자는 흐름문구 32절 U-C1 = (A)(사용자 결정 2026-12-14): 팀에 들어가면 얻는 것(함께 보기)을 먼저, 첫 주 문장.
 * 기록글 문장은 팀 버튼 아래 카드 바닥 줄(TeamlessFoot)이다 — 흐름문구 37-4 U-K1 = A(사용자 답 2026-12-14).
 */
export const TEAMLESS_COPY = {
  title: '팀과 함께 잔디를 심어 보세요',
  body: [
    '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
    '처음 팀에 들어간 주는 판정하지 않아요.',
  ],
  record: '기록글은 지금도 쓸 수 있어요.',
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

/** 팀 이야기 두 줄 — 바로 아래 팀 버튼과 이어진다(32-2). 기록글 이야기는 TeamlessFoot */
export function TeamlessBody({ className }: { className?: string }) {
  return (
    <div className={className ? `${s.body} ${className}` : s.body}>
      {TEAMLESS_COPY.body.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/**
 * 카드 바닥 줄 — '기록글은 지금도 쓸 수 있어요.' + [기록글 쓰기] (흐름문구 37-4 U-K1 = A, 시각규격 23절 L1).
 * 팀 버튼이 주 동작으로 남게 선 아래에 작은 테두리 버튼으로 둔다. 글자 · 선 · 간격은 홈 카드 바닥 줄(home .cardFoot)과 같다(동일성 ①)
 */
export function TeamlessFoot() {
  return (
    <div className={s.foot}>
      <Foot>{TEAMLESS_COPY.record}</Foot>
      <LinkButton to={paths.postNew({ type: 'devlog' })} variant="outline" size="xs" icon="pencil">
        {TEAMLESS_COPY.write}
      </LinkButton>
    </div>
  );
}

/**
 * [팀 만들기] [팀 참가] — [팀 만들기]만 채운 초록(왼쪽), [팀 참가]는 테두리. 내 팀 머리(TopActions)와 순서가 같다.
 * 채움은 시각규격 10-8 §1-1(사용자 결정 2026-12-12 — Q-1 A "안내 버튼은 테두리"를 [팀 만들기]에 한해 바꿈).
 * 순서는 사용자 결정 2026-12-12 오후(흐름문구 26-8, 화면정의서 CM-01 '팀이 없을 때' · AC-01 ② · TM-01 ①) — 같은 날 오전의 [팀 참가][팀 만들기]를 뒤집음.
 */
export function TeamlessActions() {
  return (
    <>
      <LinkButton to={paths.teamNew()} icon="plus">
        팀 만들기
      </LinkButton>
      <LinkButton to={paths.teamJoin()} variant="outline">
        팀 참가
      </LinkButton>
    </>
  );
}

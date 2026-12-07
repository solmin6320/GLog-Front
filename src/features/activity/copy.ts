import { NO_WARNING_TEXT } from '@/domain/weekly';
/**
 * AC-01 · AC-02 문구 (화면설계서 5-1-21 · 5-1-22 · A2 2-4 · 7-4). 해요체 · 한 문장 40자 이내.
 * E-40 · 5-2-7 · "아직 판정 기록이 없어요." 등은 CM-01 · PR-01과 같은 글자 — 승격 후보(@/domain/messages).
 */
export const WEEKLY_COPY = {
  title: '주간 활동',
  sub: '판정은 월요일 오전에 개인 단위로 한 번만 이뤄져요.',
  prevWeek: '이전 주',
  nextWeek: '다음 주',
  /** ③ */
  countRule: '잔디와 기록글이 둘 다 있어도 인증일은 1일로만 세요. 하루에 여러 번 활동해도 인증일은 하루예요.',
  future: '아직 오지 않은 날이에요',
  today: '오늘',
  noActivity: '활동 없음',
  /** 잔디를 모르는 날(hasGrass null) — '기여 없음' · '활동 없음'으로 쓰지 않는다 (QA 1-5, flow-copy 0절) */
  grassUnknown: '잔디 못 불러옴',
  grassUnknownCell: '못 불러옴',
  /** 잔디를 못 받은 지난 주(grassStatus FAILED · 판정 없음) ① 안내 */
  grassUnknownWeek: '이 주의 잔디를 불러오지 못했어요. 기록글만 보여 드려요.',
  /** ④ (A2 2-4) */
  conditionMet: '이번 주는 통과 예정이에요.',
  confirmMonday: '월요일 오전 판정에서 확정돼요.',
  /** ④ 팀 미소속 문구는 TEAMLESS_COPY(@/features/teams/components/Teamless) — 홈 ⑨와 같은 글자 (2-1) */
  /** ⑤ */
  noHistory: '아직 판정 기록이 없어요.',
  historyFailed: '지난 판정을 불러오지 못했어요.',
  /** 보류(HOLD) 주 — '확인 중' 배지 + E-32 (M-05) */
  holdNote: '확인 중인 주는 잔디를 불러오지 못해 판정을 미뤘어요. 다시 판정하면 결과가 나와요.',
  /** ⑥ */
  immutable: '확정된 판정은 글을 지워도 바뀌지 않아요. 관리자 정정으로만 바꿀 수 있어요.',
} as const;

export const WARNINGS_COPY = {
  title: '내 경고 · 벌칙',
  sub: '경고는 사람 단위로 쌓이고, 어느 팀에서 받았는지 함께 보여요.',
  /** ① 경고 0 (PR-01과 같은 문구) */
  noWarning: NO_WARNING_TEXT, // C12 세 화면 같은 문장
  /** 판정 보류가 남아 경고 수를 아직 셀 수 없을 때 (서버 onHold) */
  onHold: '판정을 확인하는 중이에요. 확인이 끝나면 경고 수를 보여 드려요.',
  remaining: (n: number) => `벌칙까지 ${n}회 남았어요.`, // C17 마침표
  /** ② (A2 2-4) */
  deductNext: '이번 주를 통과하면 경고 1개가 차감되고 연속 횟수는 0으로 돌아가요.',
  deductLater: '2주 연속 통과하면 가장 오래된 경고 1개가 차감돼요.',
  /** E-40 */
  penalty: '벌칙을 이행해야 경고가 사라져요. 지금은 차감되지 않아요.',
  /** ③ */
  privateTeam: '비공개 팀',
  deletedTeam: '삭제된 팀',
  historyNote: [
    '비공개 팀은 팀 이름 대신 “비공개 팀”으로 보여요.',
    '팀에서 추방되거나 팀이 삭제되면 경고에서 그 팀이 빠져요.',
    '경고에 남은 팀이 없으면 경고가 사라져요.',
  ],
  /** ④ */
  rules: [
    ['주간 미달', '인증일 3일 미만이거나 기록글이 0개면 경고 1회를 받아요.'],
    ['2주 연속 통과', '가장 오래된 경고 1개가 차감되고 연속 횟수는 0이 돼요.'],
    ['경고 3회', '벌칙 대상이 되고 차감이 멈춰요.'],
    ['면제 주간', '판정하지 않고 연속 횟수도 그대로예요.'],
  ] as const,
  /** ⑤ */
  penaltyGuide: [
    '경고가 3회가 되면 벌칙 대상이 돼요.',
    '그 뒤로는 연속 통과해도 경고가 차감되지 않아요.',
    '관리자가 오프라인에서 벌칙 이행을 확인하면 경고가 초기화돼요.',
  ],
} as const;

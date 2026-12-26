import { NO_WARNING_TEXT } from '@/domain/weekly';
/**
 * PR-01 문구 (화면설계서 5-1-9 · 5-4-9 · A2 7-6). PR-02 프로필 수정은 없앴다(QA 2026-12-05 1-3). 해요체 · 한 문장 40자 이내.
 * 두 문장인 안내 · 각주는 문장마다 하나씩 배열로 두고 Sentences로 그린다 — 문장 단위 줄바꿈 (시각규격 16-6 · 21절).
 * E-40 · 빈 상태 문구는 CM-01 · AC-01 · AC-02와 같은 글자 — 승격 후보(@/domain/messages).
 */
export const PROFILE_COPY = {
  myTitle: '내 프로필',
  title: '프로필',
  /** 없는 회원과 이용이 정지된 회원에게 같은 문장 — 정지를 드러내지 않는다 (흐름문구 40-8) */
  notFoundBody: '없는 회원이거나 지금은 볼 수 없는 회원이에요.',
  /** ④ 본인만. 이름 · 사진은 GitHub 계정 값 — GitHub 설정으로 (사용자 결정 2026-12-05) */
  editOnGithub: 'GitHub에서 바꾸기',
  editOnGithubUrl: 'https://github.com/settings/profile',
  adminMenu: '관리자 메뉴',
  /** 버튼 줄 아래, 본인만 (흐름문구 1-2). 서버가 로그인할 때마다 닉네임 · 사진을 GitHub 값으로 채운다 */
  githubSync: '사진과 이름은 GitHub에서 바꾸고 다시 로그인하면 반영돼요.',
  /** ⑦ */
  grassFailed: 'GitHub 잔디를 불러오지 못했어요.', // E-32
  grassIdentity: 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.', // E-08
  /** E-08 본인만 (Q2 2026-12-05) */
  relogin: '다시 로그인',
  privateContribution: 'GitHub에서 비공개 기여 표시를 켜야 잔디가 반영돼요.', // E-39
  /** ⑧⑨ */
  penalty: ['벌칙을 이행해야 경고가 사라져요.', '지금은 차감되지 않아요.'], // E-40
  noWarning: NO_WARNING_TEXT, // C12 세 화면 같은 문장
  /** 판정 보류가 남아 경고 수를 아직 셀 수 없을 때 (서버 onHold) */
  onHold: ['판정을 확인하는 중이에요.', '확인이 끝나면 경고 수를 보여 드려요.'],
  privateTeam: '비공개 팀',
  deletedTeam: '삭제된 팀',
  /** ⑨ 중복 집계 안내 (기능명세서 8장 · ACC-PR01-03 문구 그대로) */
  doubleCount: '경고 1개에 여러 팀이 함께 붙을 수 있어서, 팀별 합계는 누적 경고 수와 다를 수 있어요.',
  /** ⑩ */
  noHistory: '아직 판정 기록이 없어요.', // EX-PR01-03
  historyFailed: '판정 이력을 불러오지 못했어요.',
  holdNote: ['확인 중인 주는 잔디를 불러오지 못해 판정을 미뤘어요.', '다시 판정하면 결과가 나와요.'], // M-05 + E-32
  /** ⑫ */
  noPublicTeams: '공개된 소속 팀이 없어요.', // EX-PR01-02
} as const;

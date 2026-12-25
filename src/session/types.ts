/**
 * 세션 모델 (요구사항 4-1 · 계약서 3장). 화면은 status · viewer · clock만 본다.
 * 토큰이 어디 있는지, 정지 회원에게 토큰이 있는지는 세션 계층만 안다(B-01).
 * 가입은 바로 ACTIVE다. 회원 상태는 ACTIVE · SUSPENDED(이용 정지)뿐이다(사용자 결정 2026-12-12: 가입 승인제 흔적 삭제).
 * ERROR는 토큰이 있는데 시작 조회가 연결 · 서버 오류로 실패한 상태다. 로그인 화면으로 보내지 않고 오류 화면 + [다시 시도]를 보인다
 * (화면정의서 5절 E-51 · E-52 '사이트를 열 때 로그인 확인이 실패', QA 결함 1 · 사용자 지시 2026-12-12). 토큰은 지우지 않는다.
 */
export type SessionStatus = 'LOADING' | 'ERROR' | 'ANONYMOUS' | 'SUSPENDED' | 'ACTIVE';

/** 시작 조회 실패의 분류 — 오류 화면 종류(FullState network · server)와 같다 */
export type SessionFailure = 'network' | 'server';

export type Viewer = {
  /** Me.id (= Member.id) */
  id: string;
  /** Me.member.id */
  memberId: string;
  nickname: string;
  githubLogin: string;
  profileImageUrl: string | null;
  role: 'MEMBER' | 'ADMIN';
  hasTeam: boolean;
  pendingInvitationCount: number;
  /** 정지된 시각 · 관리자가 적은 사유 — 정지 중일 때만 있다(AU-03). 정지는 알지만 me를 다시 받지 못했으면 둘 다 null */
  suspendedAt: string | null;
  suspendReason: string | null;
};

/** 서버 기준 시각 (설계서 5장). 화면은 new Date()로 오늘을 정하지 않는다 */
export type Clock = {
  /** 마지막으로 세션을 조회한 순간의 서버 시각 (ISO +09:00) */
  now: string;
  /** now의 KST 날짜 'YYYY-MM-DD' */
  today: string;
  currentWeekStart: string;
  currentWeekEnd: string;
};

export type Session = {
  status: SessionStatus;
  viewer: Viewer | null;
  clock: Clock | null;
  /** status가 'ERROR'일 때만 값이 있다. 그 밖에는 null */
  failure: SessionFailure | null;
  /** 다른 탭에서 다른 회원으로 로그인해 이 탭의 회원이 바뀐 횟수. 늘어나면 가드가 홈으로 보낸다(흐름문구 43-15) */
  accountSwitches: number;
  /**
   * me 재조회 (계정 상태가 바뀌었다는 사건 뒤 · ERROR 화면의 [다시 시도]). 연결 · 서버 실패면 AppError로 reject하고 status는 그대로 둔다
   * (ERROR면 failure만 이번 실패의 분류로 바꾼다)
   */
  refresh(): Promise<SessionStatus>;
  /**
   * 일회용 code 교환 → 토큰 저장 → 캐시 비우기 → me 재조회. 같은 code는 진행 중인 교환을 같이 쓴다(StrictMode).
   * 이 탭이 시작한 로그인이 아니면(저장한 code_verifier 없음) 교환하지 않고 LOGIN_CODE_INVALID로 reject한다
   */
  completeLogin(code: string): Promise<SessionStatus>;
  /** logout(실패해도 진행) → 토큰 삭제 → ANONYMOUS(viewer null 동시) → 캐시 비우기. 이동은 호출한 쪽 · 가드가 한다 */
  signOut(): Promise<void>;
  /** 로그인을 시작할 주소(loginStart.ts). 부를 때마다 새 값을 만든다. 이 브라우저에서 로그인을 끝낼 수 없으면 reject — 이동하지 않는다 */
  beginLogin(): Promise<string>;
};

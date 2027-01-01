/**
 * 팀 채팅의 숫자 한 벌 (흐름문구 49-1 '관례로 정한 것' · 49-2 · 49-8 · 49-10). 써 보고 바꿀 수 있어 여기 한 곳에 둔다.
 */
export const CHAT = {
  /** 메시지 글자 수 상한과 글자 수를 보이기 시작하는 수(코드포인트) */
  messageMax: 4000,
  counterFrom: 3800,
  /** 채널 이름 · 팀당 채널 수 */
  channelNameMax: 20,
  channelMax: 50,
  /** 서버가 한 번에 주는 메시지 수 */
  pageSize: 20,
  /** 같은 사람이 이어 쓴 것으로 묶는 시간 — 바로 앞 메시지부터 잰다 */
  groupMs: 5 * 60_000,
  /** 읽음을 보내는 간격 */
  readGapMs: 3_000,
  /** 끊김을 알리기까지. 처음 열 때 연결을 기다리는 시간도 같다(49-6) */
  lostNoticeMs: 3_000,
  /** 흐린 줄에 '보내는 중'을 보이기까지 */
  sendingLabelMs: 300,
  /** 답을 못 받았을 때 같은 clientId로 다시 보내는 간격 */
  resendDelaysMs: [1_000, 2_000, 4_000],
  /** 이만큼 답이 없으면 답을 못 받은 것으로 본다. 명세에 값이 없어 정한 처음 값이다 */
  sendTimeoutMs: 15_000,
  /** 탭으로 돌아왔을 때 마지막으로 읽은 지 이 안이면 채널 목록을 다시 읽지 않는다 */
  rereadGapMs: 5_000,
  /** 위를 읽는 중에 다시 연결됐을 때, 가진 메시지가 나올 때까지 이어 읽는 횟수 */
  catchUpPages: 5,
  /** 화면 읽기에 읽어 주는 본문 길이 */
  spokenMax: 100,
} as const;

/** 사진과 파일 (49-20 · 49-22). 크기와 개수는 서버의 상한과 같다 */
export const CHAT_FILE = {
  /** 메시지 하나에 사진과 파일을 합쳐서 */
  max: 4,
  imageMax: 10 * 1024 * 1024,
  fileMax: 25 * 1024 * 1024,
  /** 보는 주소를 믿는 시간. 서버는 1시간짜리를 준다 */
  urlFreshMs: 50 * 60_000,
} as const;

/** 실시간 연결 (49-2 하트비트 · 49-10) */
export const REALTIME = {
  /** 서버는 20초마다 보낸다. 10000으로 두면 멀쩡한 연결이 끊길 수 있다(백엔드 계약 2절) */
  heartbeatIncomingMs: 20_000,
  /** 뒤로 간 탭은 타이머가 느려져 보내지 않는다 */
  heartbeatOutgoingMs: 0,
  /** 받기 간격의 두 배(40초) 넘게 조용하면 끊긴 것으로 본다 */
  heartbeatMisses: 2,
  /** 연결 하나를 여는 데 기다리는 시간. 서버도 10초 안에 CONNECT가 없으면 닫는다 */
  connectTimeoutMs: 10_000,
  /** 이만큼 이어졌으면 다음에 끊겼을 때 간격을 처음부터 센다. 열리자마자 닫히는 일이 되풀이될 때 간격이 늘어나게 한다 */
  stableMs: 30_000,
  retryFirstMs: 1_000,
  retryMaxMs: 30_000,
  /** 간격을 앞뒤로 흩뜨리는 비율 */
  retryJitter: 0.2,
  /** 채팅이 아닌 화면은 첫 화면이 한가해질 때 라이브러리를 받는다. 이 안에 한가해지지 않으면 그냥 받는다 */
  idleTimeoutMs: 2_000,
  /** 한가해짐을 알려 주지 않는 브라우저(Safari)가 기다리는 시간 */
  idleFallbackMs: 1_000,
} as const;

/**
 * n번째 다시 연결까지 기다리는 시간. 처음(0)은 바로, 그다음은 1 · 2 · 4 … 30초를 조금씩 흩뜨린다(49-10).
 * random은 0 이상 1 미만
 */
export function reconnectDelay(attempt: number, random: number = Math.random()): number {
  if (attempt <= 0) return 0;
  const base = Math.min(REALTIME.retryMaxMs, REALTIME.retryFirstMs * 2 ** (attempt - 1));
  return Math.round(base * (1 + REALTIME.retryJitter * (random * 2 - 1)));
}

/**
 * 화면 문구 (요구사항 5-4 · A3 7-2 · A2 7장). 순수 TS — 웹 · 앱이 같이 쓴다.
 * 규칙: 해요체 · 한 문장 40자 이내 · 사용자 탓 금지 · 기술 용어(토큰 · 서버 · API · 401 · GraphQL) 금지 · 이모지 금지.
 */

export type JosaPair = '을/를' | '이/가' | '은/는' | '과/와' | '으로/로';

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const JONG_RIEUL = 8; // ㄹ

/** 끝 글자의 받침: 'none' 받침 없음 · 'rieul' ㄹ 받침 · 'other' 그 밖의 받침 · null 모름 */
type Final = 'none' | 'rieul' | 'other' | null;

/** 숫자를 한국어로 읽을 때 끝소리: 0 영 · 1 일 · 2 이 · 3 삼 · 4 사 · 5 오 · 6 육 · 7 칠 · 8 팔 · 9 구 */
const DIGIT_FINAL: Final[] = ['other', 'rieul', 'none', 'other', 'none', 'none', 'other', 'rieul', 'rieul', 'none'];

function finalOfNumber(digits: string): Final {
  const n = digits.replace(/^0+(?=\d)/, '');
  const last = Number(n[n.length - 1]);
  if (last !== 0 || n === '0') return DIGIT_FINAL[last] ?? null;
  // 10 십 · 100 백 · 1000 천 · 10000 만 … 모두 받침이 있고 ㄹ은 아니다
  return 'other';
}

/** 괄호 · 따옴표 · 공백 · 마침표는 건너뛰고 읽는다 — '닉네임(별명)' → '명' */
const SKIP_TAIL = /[\s)\]}'"’”.,!?…》」』]+$/u;

function finalOf(word: string): Final {
  const w = word.replace(SKIP_TAIL, '');
  if (!w) return null;
  const digits = /(\d+)$/.exec(w);
  if (digits?.[1]) return finalOfNumber(digits[1]);
  const code = w.charCodeAt(w.length - 1);
  if (code < HANGUL_START || code > HANGUL_END) return null;
  const jong = (code - HANGUL_START) % 28;
  if (jong === 0) return 'none';
  return jong === JONG_RIEUL ? 'rieul' : 'other';
}

/**
 * 받침에 맞는 조사를 붙인 낱말을 돌려준다. josa('닉네임', '을/를') → '닉네임을'
 * 한글 · 숫자(한국어 읽기)만 판단한다. 그 밖의 글자는 뒤쪽 형태('를' · '가' · '는' · '와' · '로')를 쓴다.
 */
export function josa(word: string, pair: JosaPair): string {
  const [withFinal, withoutFinal] = pair.split('/') as [string, string];
  const f = finalOf(word);
  let particle: string;
  if (pair === '으로/로') particle = f === 'other' ? withFinal : withoutFinal;
  else particle = f === 'other' || f === 'rieul' ? withFinal : withoutFinal;
  return `${word}${particle}`;
}

export const MSG = {
  forbidden: '이 페이지에 들어올 권한이 없어요.',
  /** 비공개 팀의 현황판(TM-05)이 막힐 때만 붙는 보조 문장. 관리자도 볼 수 있어 '팀원만'이라고 하지 않는다 (흐름문구 45-6) */
  privateTeamBoard: '비공개 팀은 팀원과 관리자만 볼 수 있어요.',
  notFound: '찾는 내용이 없어요. 삭제됐을 수 있어요.',
  server: '잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.',
  network: '인터넷 연결을 확인해 주세요.',
  expired: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  deletedPost: '삭제된 글이에요.',
  required: (label: string): string => `${josa(label, '을/를')} 입력해 주세요.`,
  searchTooShort: '2자 이상 입력해 주세요.',
  previewStale: '다른 변경이 먼저 반영됐어요. 바뀐 결과를 다시 확인해 주세요.',
  saved: '저장했어요.',
  deleted: '삭제했어요.',
  copied: '복사했어요.',
  copyFailed: '복사하지 못했어요. 직접 골라서 복사해 주세요.',
  /** 새 내용 안내(UpdateNotice)의 [새로고침]을 누른 뒤 (흐름문구 41-21 ③ · 38-18 ①) */
  updated: '새 내용을 불러왔어요.',
  /** AU-03을 열어 둔 사이 정지가 풀려 홈으로 갈 때 (흐름문구 40-5) */
  suspensionLifted: '이용 정지가 풀렸어요.',
  /** 읽는 중에 다른 탭에서 계정이 바뀜 (흐름문구 43-15) */
  accountSwitched: '다른 탭에서 로그인한 계정으로 바꿨어요.',
};

/* ---------- 쓰기 빈도 제한 RATE_LIMITED (흐름문구 35-2 · 35-3 · 29-12 ③) ---------- */

/**
 * 빈도 제한이 걸리는 쓰기 — 백엔드 Mutation 이름 그대로(WriteKind.java · 29-12 B3 초대).
 */
export type WriteKind =
  | 'createPost'
  | 'updatePost'
  | 'deletePost'
  | 'createComment'
  | 'updateComment'
  | 'deleteComment'
  | 'createTeam'
  | 'sendChatMessage'
  | 'editChatMessage'
  | 'deleteChatMessage'
  | 'createChatAttachmentUpload'
  | 'createTeamImageUpload'
  | 'inviteToTeam';

/** 35-2 표: minute = 1분 문구(잠시 뒤에), day = 하루 문구(내일 다시). 하루 상한이 없는 쓰기는 day가 없다 */
export const RATE_LIMIT_COPY: Record<WriteKind, { minute: string; day?: string }> = {
  createPost: { minute: '글을 너무 자주 등록했어요. 잠시 뒤에 다시 등록해 주세요.', day: '오늘은 글을 더 등록할 수 없어요. 내일 다시 등록해 주세요.' },
  updatePost: { minute: '글을 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.' },
  deletePost: { minute: '글을 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.' },
  createComment: { minute: '댓글을 너무 자주 등록했어요. 잠시 뒤에 다시 등록해 주세요.', day: '오늘은 댓글을 더 등록할 수 없어요. 내일 다시 등록해 주세요.' },
  updateComment: { minute: '댓글을 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.' },
  deleteComment: { minute: '댓글을 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.' },
  createTeam: { minute: '팀을 너무 자주 만들었어요. 잠시 뒤에 다시 만들어 주세요.' },
  sendChatMessage: { minute: '메시지를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.', day: '오늘은 메시지를 더 보낼 수 없어요. 내일 다시 보내 주세요.' },
  editChatMessage: { minute: '메시지를 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.' },
  deleteChatMessage: { minute: '메시지를 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.' },
  createChatAttachmentUpload: { minute: '사진과 파일을 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.' }, // 49-21
  createTeamImageUpload: { minute: '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.', day: '오늘은 팀 이미지를 더 올릴 수 없어요. 내일 다시 올려 주세요.' }, // 47-5
  inviteToTeam: { minute: '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.', day: '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.' },
};

/**
 * 프로필 팀 고르기 창에서 한 번에 초대할 수 있는 팀 수 (흐름문구 29-13 ③). 서버의 초대 1분 상한(회원당 10번, 팀 수만큼 셈)과 같은 값이라
 * 11번째부터는 반드시 막힌다 — 서버 설정이 바뀌면 함께 바꾼다
 */
export const INVITE_TEAMS_MAX = 10;

/** 표에 없는 쓰기에서 RATE_LIMITED가 올 때 (35-3 마지막 줄). 서버 문구의 '요청'은 쓰지 않는다 */
const RATE_LIMIT_GENERIC = '너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요.';

/** 1분 제한의 남은 초는 서버가 1~60으로 자른다 → 60을 넘으면 하루 제한뿐이다(35-1 · 35-3) */
const MINUTE_WINDOW_SECONDS = 60;
const isDailyLimit = (retryAfterSeconds: unknown): boolean =>
  typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > MINUTE_WINDOW_SECONDS;

/**
 * RATE_LIMITED 문구 = 쓰기 종류 × retryAfterSeconds (35-3 표).
 * - 숫자이고 60 이하 · 없음 · 숫자 아님 → 1분 문구
 * - 숫자이고 60 초과 → 하루 문구. 하루 상한이 없는 쓰기는 1분 문구('내일'이라는 틀린 약속을 하지 않는다)
 * - 종류를 모르면 '너무 자주 시도했어요. …'
 * 남은 때를 숫자로 보이지 않는다(3-4 '다시 누를 수 있는 때'는 잔디만).
 */
export function rateLimitMessage(kind: WriteKind | undefined, retryAfterSeconds: unknown): string {
  if (!kind) return RATE_LIMIT_GENERIC;
  const copy = RATE_LIMIT_COPY[kind];
  return isDailyLimit(retryAfterSeconds) && copy.day ? copy.day : copy.minute;
}

/* ---------- 팀 레포 연결 상한 TEAM_REPO_LIMIT_EXCEEDED (흐름문구 35-4, U-R2 = A) ---------- */

/** 레포 연결 구역(TM-06)의 상한 글자. limit = 서버가 주는 Team.repoLinkLimit. reached는 서버 문구와 같은 글자다 */
export const TEAM_REPO_LIMIT_COPY = {
  reached: (limit: number): string => `레포는 팀당 ${limit}개까지 연결할 수 있어요.`,
  unlinkHint: '연결을 해제하면 새 레포를 연결할 수 있어요.',
  /** 목록 머리 오른쪽 '{n}/20' */
  count: (n: number, limit: number): string => `${n}/${limit}`,
  /** 그 숫자의 읽기 이름 */
  countLabel: (n: number, limit: number): string => `연결한 레포 ${n}개, 최대 ${limit}개`,
};

/** 레포 연결 구역의 글자 (흐름문구 49-24) */
export const TEAM_REPO_COPY = {
  title: '레포 연결',
  help: '레포의 이슈 소식을 고른 채널에 올려 드려요.',
  noChannel: '채널이 있어야 레포를 연결할 수 있어요.',
  linked: '연결을 만들었어요. GitHub에서 마저 설정해 주세요.',
  nameRequired: '레포 이름을 입력해 주세요.',
  nameInvalid: "'주인/레포' 꼴로 입력해 주세요.",
  duplicate: '이미 연결한 레포예요.',
  channelGone: '없어진 채널이에요. 다른 채널을 골라 주세요.',
  secretTitle: '비밀값을 새로 만들까요?',
  secretBody: ['옛 값은 바로 쓸 수 없게 돼요.', 'GitHub에도 새 값을 넣어 주세요.'],
  secretRenewed: '비밀값을 새로 만들었어요. GitHub에도 넣어 주세요.',
  secretHidden: '가려 둔 비밀값',
  unlinkTitle: (repo: string): string => `'${repo}' 연결을 해제할까요?`,
  unlinkBody: ['이슈 소식이 더 올라오지 않아요.', '올라온 소식은 남아요.'],
  unlinked: '연결을 해제했어요.',
  /** 다른 탭에서 이미 해제한 연결 */
  gone: '이미 해제된 연결이에요.',
  rowChannel: (repo: string): string => `${repo} 소식을 올릴 채널`,
} as const;

/* ---------- 팀 채팅 (흐름문구 49-8 ~ 49-13) ---------- */

const CHAT_KEPT = '쓴 글은 그 채널 입력칸에 있어요.';
const REPLY_KEPT = '쓴 글은 그 답글 입력칸에 있어요.';
/** 사진이나 파일만 보냈다 — '쓴 글'이 없다 (49-8, PM 2027-01-01) */
const CHAT_KEPT_FILES = '보내지 못한 것은 그 채널 입력칸에 있어요.';
const REPLY_KEPT_FILES = '보내지 못한 것은 그 답글 입력칸에 있어요.';

export const CHAT_MSG = {
  /** 답을 못 받음. 돌려놓은 글이 혼자일 때 · 다른 글과 합쳐졌을 때 */
  sendUnconfirmed: '보냈는지 확인하지 못했어요. 고치지 않고 다시 보내면 두 번 올라가지 않아요.',
  sendUnconfirmedMerged: '보냈는지 확인하지 못했어요. 목록에 있는지 먼저 확인해 주세요.',
  sendFailed: '메시지를 보내지 못했어요. 조금 뒤에 다시 보내 주세요.',
  /** 다른 채널이나 화면으로 떠난 뒤. filesOnly = 돌려놓은 것에 글이 하나도 없다 */
  sendFailedAway: (channel: string, filesOnly = false): string => `'${channel}'에 메시지를 보내지 못했어요. ${filesOnly ? CHAT_KEPT_FILES : CHAT_KEPT}`,
  sendUnconfirmedAway: (channel: string, filesOnly = false): string => `'${channel}'에 메시지를 보냈는지 확인하지 못했어요. ${filesOnly ? CHAT_KEPT_FILES : CHAT_KEPT}`,
  /** 떠난 채널이 삭제됐다 — 돌려놓을 입력칸이 없다 */
  sendFailedChannelGone: (channel: string): string => `'${channel}' 채널이 삭제돼 메시지를 보내지 못했어요.`,
  /** 답글을 보내고 떠난 뒤(49-15, 2026-12-31 PM 확인). 원래 메시지가 지워졌으면 돌려놓을 입력칸이 없다 */
  replyFailedAway: (channel: string, filesOnly = false): string => `'${channel}'에 답글을 보내지 못했어요. ${filesOnly ? REPLY_KEPT_FILES : REPLY_KEPT}`,
  replyUnconfirmedAway: (channel: string, filesOnly = false): string => `'${channel}'에 답글을 보냈는지 확인하지 못했어요. ${filesOnly ? REPLY_KEPT_FILES : REPLY_KEPT}`,
  replyFailedGone: '메시지가 삭제돼 답글을 보내지 못했어요.',
  messageTooLong: '메시지는 4000자까지 쓸 수 있어요.',
  messageEdited: '메시지를 수정했어요.',
  messageGone: '이미 삭제된 메시지예요.',
  lost: '연결이 끊겨 새 메시지가 늦을 수 있어요.',
  reconnected: '다시 연결됐어요.',
  /** 채널이나 팀이 없어져 보낼 곳이 없는 글 — [글 복사] 상자(49-10) */
  keepCopy: '쓴 글은 보낼 수 없으니 필요하면 복사해 두세요.',
  channelCreated: '채널을 만들었어요.',
  channelDeleted: '채널을 삭제했어요.',
  channelGone: '이미 삭제된 채널이에요.',
  channelLeaderOnly: '팀장만 할 수 있어요.',
  /** 채널 알림 끄기 · 켜기(49-17) */
  muted: '알림을 껐어요. 나를 부른 메시지는 알려 드려요.',
  unmuted: '알림을 켰어요.',
} as const;

/** 사진과 파일 (49-20 ~ 49-22) */
export const CHAT_FILE_MSG = {
  tooMany: '사진과 파일은 합쳐서 4개까지 보낼 수 있어요.',
  imageTooBig: '사진은 10MB까지 올릴 수 있어요.',
  fileTooBig: '파일은 25MB까지 올릴 수 있어요.',
  empty: '빈 파일은 올릴 수 없어요.',
  folder: '폴더는 올릴 수 없어요. 파일을 골라 주세요.',
  someRefused: (n: number): string => `${n}개는 붙이지 못했어요. 크기와 종류를 확인해 주세요.`,
  /** 붙인 것 하나의 상태와 버튼의 읽기 이름 */
  attach: '사진 · 파일 붙이기',
  dropHere: '여기에 놓으면 붙어요.',
  waiting: '기다리는 중',
  uploading: (percent: number): string => `올리는 중 ${percent}%`,
  failed: '올리지 못했어요.',
  cancelLabel: (name: string): string => `${name} 올리기 취소`,
  removeLabel: (name: string): string => `${name} 빼기`,
  retryLabel: (name: string): string => `${name} 다시 올리기`,
  /** 화면 읽기에 알리는 말. 퍼센트는 읽지 않는다 */
  saidDone: (name: string): string => `${name}, 올렸어요.`,
  saidFailed: (name: string): string => `${name}, 올리지 못했어요.`,
  /** [보내기]를 눌렀는데 보낼 수 없는 까닭(안내) */
  stillUploading: '아직 올리는 중이에요. 다 올라가면 보내 주세요.',
  hasFailed: '올리지 못한 것이 있어요. 다시 올리거나 빼고 보내 주세요.',
  /** 수정 칸 */
  editKeeps: '붙인 사진과 파일은 바꿀 수 없어요.',
  /** 보기 · 내려받기. unchecked는 좁으면 문장 사이에서 꺾는다 */
  unchecked: ['검사하지 않은 파일이에요.', '믿을 수 있을 때만 받아 주세요.'],
  imageFailed: '사진을 불러오지 못했어요.',
  downloadFailed: (kind: 'IMAGE' | 'FILE'): string => `${kind === 'IMAGE' ? '사진을' : '파일을'} 내려받지 못했어요. 조금 뒤에 다시 시도해 주세요.`,
  downloadLabel: (name: string, size: string): string => `${name}, ${size}, 내려받기`,
  /** 알림의 미리보기가 빈 글자일 때 */
  previewEmpty: '사진이나 파일을 보냈어요.',
} as const;

/** 올리지 못한 까닭의 토스트(49-21). null = 토스트 없이 그것만 '올리지 못했어요.' */
export function chatUploadFailure(e: { code: string; retryAfterSeconds?: unknown }): ChatNotice | null {
  if (e.code === 'RATE_LIMITED') return { tone: 'info', text: rateLimitMessage('createChatAttachmentUpload', e.retryAfterSeconds) };
  if (e.code === 'VALIDATION_FAILED') return { tone: 'error', text: '올릴 수 없는 파일이에요.' };
  if (!UPLOAD_TOLD.has(e.code)) return null;
  return { tone: e.code === 'CHAT_ATTACHMENT_EXECUTABLE' || e.code === 'CHAT_ATTACHMENT_UNAVAILABLE' ? 'error' : 'info', text: messageFor(e) };
}
const UPLOAD_TOLD: ReadonlySet<string> = new Set(['CHAT_ATTACHMENT_EXECUTABLE', 'CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED', 'CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED', 'CHAT_ATTACHMENT_UNAVAILABLE']);

/** 사진이나 파일 때문에 보내지 못함(49-21). 올릴 때와 글자가 다르다 */
const SEND_FILE_ERRORS: Partial<Record<string, string>> = {
  CHAT_ATTACHMENT_EXECUTABLE: '실행 파일이 있어 보내지 못했어요. 빼고 다시 보내 주세요.',
  CHAT_ATTACHMENT_UNAVAILABLE: '지금은 사진과 파일을 보낼 수 없어요. 조금 뒤에 다시 보내 주세요.',
  CHAT_ATTACHMENT_INVALID: '사진이나 파일을 확인하지 못했어요. 다시 올려 주세요.',
};

/** 채널 이름 칸 아래에 보이는 오류(49-12). tooLong은 화면이 보내기 전에 본다 */
export const CHAT_CHANNEL_NAME_ERRORS = {
  empty: '채널 이름을 입력해 주세요.',
  tooLong: '채널 이름은 20자까지 쓸 수 있어요.',
  invalid: '채널 이름을 다시 확인해 주세요.',
  duplicate: '이미 있는 채널 이름이에요.',
} as const;

/** 채널 만들기 · 이름 바꾸기의 오류가 칸 아래 것이면 그 글자, 토스트로 말할 것이면 null */
export function channelNameError(code: string): string | null {
  if (code === 'CHAT_CHANNEL_NAME_REQUIRED') return CHAT_CHANNEL_NAME_ERRORS.empty;
  if (code === 'CHAT_CHANNEL_NAME_DUPLICATE') return CHAT_CHANNEL_NAME_ERRORS.duplicate;
  return code === 'VALIDATION_FAILED' ? CHAT_CHANNEL_NAME_ERRORS.invalid : null;
}

export type ChatSendFailure = {
  code: string;
  retryAfterSeconds?: unknown;
  /** 답을 못 받음(저장됐을 수 있다) · 서버가 거절함 */
  kind: 'unconfirmed' | 'rejected';
  /** 돌려놓은 글이 혼자다 */
  alone: boolean;
  /** 그 채널을 보고 있지 않다 */
  away: boolean;
  /** 답글이다(49-15) */
  reply?: boolean;
  /** 돌려놓은 것이 사진이나 파일뿐이다 */
  filesOnly?: boolean;
  channel: string;
};
export type ChatNotice = { tone: 'info' | 'error'; text: string };

/** 보내지 못한 메시지의 토스트(49-8 · 49-13). null = 토스트 없이 화면이 말한다(로그인 풀림 · 정지 · 채널이나 팀이 없어짐) */
export function chatSendFailure(f: ChatSendFailure): ChatNotice | null {
  const error = (text: string): ChatNotice => ({ tone: 'error', text });
  if (f.code === 'UNAUTHENTICATED' || f.code === 'ACCOUNT_SUSPENDED') return null;
  if (f.away && f.code === 'NOT_FOUND') return error(f.reply ? CHAT_MSG.replyFailedGone : CHAT_MSG.sendFailedChannelGone(f.channel));
  if (f.away && f.reply) return error(f.kind === 'unconfirmed' ? CHAT_MSG.replyUnconfirmedAway(f.channel, f.filesOnly) : CHAT_MSG.replyFailedAway(f.channel, f.filesOnly));
  if (f.away) return error(f.kind === 'unconfirmed' ? CHAT_MSG.sendUnconfirmedAway(f.channel, f.filesOnly) : CHAT_MSG.sendFailedAway(f.channel, f.filesOnly));
  if (f.kind === 'unconfirmed') return error(f.alone ? CHAT_MSG.sendUnconfirmed : CHAT_MSG.sendUnconfirmedMerged);
  if (f.code === 'NOT_FOUND' || f.code === 'FORBIDDEN') return null;
  if (f.code === 'RATE_LIMITED') return { tone: 'info', text: rateLimitMessage('sendChatMessage', f.retryAfterSeconds) };
  return error(f.code === 'VALIDATION_FAILED' ? messageFor(f) : (SEND_FILE_ERRORS[f.code] ?? CHAT_MSG.sendFailed));
}

/* ---------- 회원 관리 오류 (흐름문구 40-4) ---------- */

/** 정지의 CONFLICT는 까닭이 넷이고 서버가 가르지 않아 '이미 정지된'이라고 쓰지 않는다 */
export const MEMBER_ADMIN_ERRORS = {
  suspend: { CONFLICT: '지금은 정지할 수 없는 회원이에요. 바뀐 목록을 확인해 주세요.', NOT_FOUND: '찾을 수 없는 회원이에요.' },
  unsuspend: { CONFLICT: '이미 정지가 풀린 회원이에요.', NOT_FOUND: '찾을 수 없는 회원이에요.' },
  promote: { CONFLICT: '지금은 관리자로 지정할 수 없는 회원이에요. 바뀐 목록을 확인해 주세요.', NOT_FOUND: '찾을 수 없는 회원이에요.' },
} as const;

/** 코드별 기본 문구 (A3 7-2). 화면마다 다른 문구는 overrides로 덮는다 (예: ALREADY_TEAM_MEMBER의 E-16 · E-17) */
const BY_CODE: Record<string, string> = {
  UNAUTHENTICATED: MSG.expired, // E-03
  ACCOUNT_SUSPENDED: '이용이 정지된 계정이에요. 동아리 관리자에게 문의해 주세요.',
  FORBIDDEN: MSG.forbidden, // E-09
  NOT_FOUND: MSG.notFound, // E-53
  TEAM_MEMBER_NOT_FOUND: MSG.notFound, // 추방. [팀장 넘기기]는 화면이 덮는다(40-8)
  POST_DELETED: MSG.deletedPost, // E-31
  LOGIN_CODE_INVALID: '로그인 정보가 만료됐어요. 처음부터 다시 해 주세요.', // E-05 · E-06
  LOGIN_STORAGE_BLOCKED: '이 브라우저 설정에서는 로그인할 수 없어요. 쿠키와 사이트 데이터 저장을 허용한 뒤 다시 로그인해 주세요.', // AU-02 (PM 결정 2026-12-23)
  VALIDATION_FAILED: '입력한 내용을 다시 확인해 주세요.',
  INVITE_CODE_NOT_FOUND: '그런 초대코드가 없어요. 다시 확인해 주세요.', // E-10
  ALREADY_TEAM_MEMBER: '이미 참가한 팀이에요.', // E-11 (TM-06은 E-16, TM-04는 E-17로 덮는다)
  TEAM_JOIN_BLOCKED: '이 팀에는 참가할 수 없어요. 팀장에게 문의해 주세요.', // E-12
  INVITEE_NOT_FOUND: '그 아이디의 회원을 찾을 수 없어요. 먼저 가입해야 초대할 수 있어요.', // E-15
  INVITATION_DUPLICATE: '이미 초대를 보냈어요. 상대가 수락하면 팀원이 돼요.',
  TEAM_GONE: '없어진 팀이에요.', // E-18
  LAST_MEMBER: '다른 팀원이 없어 나갈 수 없어요. 팀 삭제만 할 수 있어요.', // 흐름문구 30-5
  TEAM_HAS_ACTIVE_WARNINGS: '경고가 남아 있는 팀은 삭제할 수 없어요. 시스템 관리자에게 요청해 주세요.', // 기능명세서 2장 팀 삭제 (2026-12-09)
  EXEMPTION_DUPLICATE: '이미 요청한 주간이에요.', // E-47
  JUDGMENT_NOT_CORRECTABLE: MSG.server, // 서버 오류 표준형 (A3 7-2)
  SYSTEM_NOTICE_UNDELETABLE: '고정 공지는 삭제할 수 없어요.', // EX-AD01-02
  PREVIEW_STALE: MSG.previewStale,
  RATE_LIMITED: RATE_LIMIT_GENERIC, // 쓰기 종류는 rateLimitMessage로 고른다(35-3)
  TEAM_REPO_LIMIT_EXCEEDED: TEAM_REPO_LIMIT_COPY.reached(20), // 35-4. 상한을 아는 화면은 Team.repoLinkLimit로 덮는다
  // 팀 이미지 (흐름문구 47-5). 팀 관리의 [저장]에서 보인다 — 만들기와 떠난 뒤의 말은 teamImageLater
  TEAM_IMAGE_UNREADABLE: '이미지를 열지 못했어요. 다른 이미지를 골라 주세요.',
  TEAM_IMAGE_INVALID: '올릴 수 없는 이미지예요. 다른 이미지를 골라 주세요.',
  TEAM_IMAGE_UPLOAD_FAILED: '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.',
  TEAM_IMAGE_UPLOAD_EXPIRED: '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.',
  TEAM_IMAGE_UNAVAILABLE: '지금은 이미지를 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.',
  CHAT_CHANNEL_NAME_REQUIRED: CHAT_CHANNEL_NAME_ERRORS.empty, // 49-12
  CHAT_CHANNEL_NAME_DUPLICATE: CHAT_CHANNEL_NAME_ERRORS.duplicate,
  CHAT_CHANNEL_LIMIT_EXCEEDED: '채널은 50개까지 만들 수 있어요.',
  // 채팅의 사진과 파일을 올릴 때(49-21). 보낼 때의 글자는 SEND_FILE_ERRORS
  CHAT_ATTACHMENT_EXECUTABLE: '실행 파일은 올릴 수 없어요.',
  CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED: '오늘 올릴 수 있는 양을 넘었어요. 내일 다시 올려 주세요.',
  CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED: '올리고 보내지 않은 것이 너무 많아요. 내일 다시 올려 주세요.',
  CHAT_ATTACHMENT_UNAVAILABLE: '지금은 사진과 파일을 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.',
  CHAT_ATTACHMENT_INVALID: '사진이나 파일을 확인하지 못했어요. 다시 올려 주세요.',
  CHAT_ATTACHMENT_UPLOAD_FAILED: CHAT_FILE_MSG.failed,
  NO_ANSWER: MSG.server,
  RECALC_BUSY: MSG.server, // E-52
  INTERNAL: MSG.server, // E-52
  NOT_AVAILABLE: '아직 서버에 연결되지 않은 기능이에요. 저장되지 않았어요.', // bridge 모드 미연결 기능
  NETWORK: MSG.network, // E-51
};

/** VALIDATION_FAILED의 field별 문구 — 프로필 사진 업로드(REST 413 · 415, E-56) */
const BY_FIELD: Record<string, string> = {
  'file.size': '5MB 이하 이미지만 올릴 수 있어요.',
  'file.type': 'jpg, png, webp만 올릴 수 있어요.',
};

/** 오류 → 화면 문구. 모르는 코드는 표준 서버 오류 문구 */
export function messageFor(err: { code: string; field?: string }, overrides?: Partial<Record<string, string>>): string {
  const override = overrides?.[err.code];
  if (override) return override;
  if (err.code === 'VALIDATION_FAILED' && err.field) {
    const byField = BY_FIELD[err.field];
    if (byField) return byField;
  }
  return BY_CODE[err.code] ?? MSG.server;
}

/* ---------- 팀 이미지를 저장하지 못함 (흐름문구 47-5) ---------- */

/**
 * - action: 올리기(set) · 지우기(remove)
 * - unconfirmed: 마지막 걸음(setTeamImage)의 답만 받지 못했다. 이미 올라가 있을 수 있어 '올리지 못했어요'라고 하지 않는다
 */
export type TeamImageFailure = { action: 'set' | 'remove'; code: string; retryAfterSeconds?: number; unconfirmed: boolean };

/** 지우기 실패에서 공용 문구를 쓰는 코드. 나머지는 '지우지 못했어요' */
const REMOVE_COMMON: ReadonlySet<string> = new Set(['FORBIDDEN', 'NOT_FOUND', 'NETWORK']);

/** 팀 관리(TM-06)의 칸이 열려 있을 때 — [저장]을 다시 누르면 이미지만 다시 보낸다 */
export function teamImageRetry(f: TeamImageFailure): string {
  if (f.unconfirmed) return '이미지가 바뀌었는지 확인하지 못했어요. [저장]을 다시 눌러 주세요.';
  if (f.action === 'remove' && !REMOVE_COMMON.has(f.code)) return '이미지를 지우지 못했어요. [저장]을 다시 눌러 주세요.';
  if (f.code === 'RATE_LIMITED') return rateLimitMessage('createTeamImageUpload', f.retryAfterSeconds);
  return messageFor(f);
}

/** 그 자리에서 다시 할 수 없을 때(팀을 만든 뒤 · 화면을 떠난 뒤) — 팀 관리로 보낸다 */
export function teamImageLater(f: TeamImageFailure): string {
  if (f.unconfirmed) return '이미지가 올라갔는지는 확인하지 못했어요. 팀 관리에서 확인해 주세요.';
  if (f.action === 'remove') return '이미지를 지우지 못했어요. 팀 관리에서 확인해 주세요.';
  return `이미지는 올리지 못했어요. ${uploadLater(f)}`;
}

function uploadLater({ code, retryAfterSeconds }: TeamImageFailure): string {
  if (code === 'TEAM_IMAGE_INVALID') return '팀 관리에서 다른 이미지를 올려 주세요.';
  if (code === 'TEAM_IMAGE_UNAVAILABLE') return '조금 뒤에 팀 관리에서 다시 올려 주세요.';
  if (code === 'RATE_LIMITED') return `${isDailyLimit(retryAfterSeconds) ? '내일' : '잠시 뒤에'} 팀 관리에서 다시 올려 주세요.`;
  return '팀 관리에서 다시 올려 주세요.';
}

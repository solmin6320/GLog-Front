/**
 * 보내는 줄과 쓰던 글, 붙인 사진과 파일 (흐름문구 49-8 · 49-11 · 49-15 · 49-21). 입력칸(채널 · 스레드)마다 따로 있다. 회원 하나에 하나이고 이 탭의 메모리에만 있다.
 * 채팅 화면을 떠나도 보내기와 올리기는 이어지고 쓰던 글이 남아야 해서 화면이나 teamChat.ts가 아니라 여기 둔다.
 * 로그아웃 · 회원 변경 · 정지로 세션이 Apollo 캐시를 비울 때 함께 지운다. 쓰던 글이 있어 화면을 붙잡는 동안(43-14)에는 비우지 않는다.
 */
import type { ApolloClient } from '@apollo/client';
import { clientIdFor, EMPTY_DRAFT, restoreToDraft, settleDraft, type Draft } from '@/domain/chatDraft';
import { fileKindOf, pickAttachable, type Picked } from '@/domain/chatFiles';
import { isDeliveryOf, type ChatMessage, type PendingMessage } from '@/domain/chatMessages';
import { CHAT, CHAT_FILE } from '@/domain/chatRules';
import { checkMessage, normalizeMessage } from '@/domain/chatText';
import type { ChatNotice } from '@/domain/messages';
import { putChatFile } from '@/shared/api/chatStorage';
import { appError, normalizeError, type AppError } from '@/shared/api/errors';
import { createChatApi, type ChatApi } from './api';
import { createUploadQueue, type AttachedFile, type PutFile, type Upload } from './uploads';

/** 입력칸 하나. parentId = 답글을 달 원래 메시지, 채널의 입력칸이면 null. name = 채널 이름 */
export type SendPlace = { channelId: string; parentId: string | null; name: string };
type Place = Omit<SendPlace, 'name'>;
/** 입력칸의 열쇠. 채널 id는 숫자이고 메시지 id는 24자라 겹치지 않는다 */
const keyOf = (p: Place) => p.parentId ?? p.channelId;

/** 보내지 못했다. 글은 이미 그 입력칸의 쓰던 글로 돌아갔다. 떠난 채널이나 원래 메시지가 삭제됐으면(NOT_FOUND) 돌려놓을 곳이 없어 지웠다 */
export type SendFailure = {
  place: SendPlace;
  /** 답을 못 받음(저장됐을 수 있다) · 서버가 거절함 */
  kind: 'unconfirmed' | 'rejected';
  error: AppError;
  /** 돌려놓은 글이 혼자다 — 고치지 않고 다시 보내면 두 번 올라가지 않는다 */
  alone: boolean;
  /** 그 입력칸이 보이지 않는다 */
  away: boolean;
  /** 돌려놓은 것이 사진이나 파일뿐이다 */
  filesOnly: boolean;
};

/** uploading = 아직 올리는 중, uploadFailed = 올리지 못한 것이 있음, tooManyFiles = 돌려놓은 것과 합쳐 4개를 넘음 */
export type SendResult = 'sent' | 'empty' | 'tooLong' | 'uploading' | 'uploadFailed' | 'tooManyFiles' | 'offline';

/** 올리다가 서버가 거절했다. 그 입력칸이 보이지 않아도 알린다 */
export type UploadRefusal = { place: Place; error: AppError };

/** 입력칸이 보는 모양. restored가 바뀌면 글이 앞에 끼어들었다 — 커서를 inserted만큼 옮긴다. files = 붙인 차례 */
export type DeskChannel = { draft: Draft; files: readonly AttachedFile[]; pending: readonly PendingMessage[]; restored: number; inserted: number };

type Item = PendingMessage & { place: SendPlace; files: readonly Upload[]; arrived: () => void; done: Promise<'arrived'> };
type Slot = { place: Place; view: DeskChannel; files: Upload[]; items: Item[]; busy: boolean; failed: Omit<SendFailure, 'alone' | 'away' | 'filesOnly'> | null; /** 보낼 곳이 없어져 지웠다(forget) */ gone: boolean };

export type ChatDesk = ReturnType<typeof createChatDesk>;

const EMPTY_VIEW: DeskChannel = { draft: EMPTY_DRAFT, files: [], pending: [], restored: 0, inserted: 0 };

const wait = (ms: number) => new Promise<'time'>((resolve) => setTimeout(() => resolve('time'), ms));

/** 답을 못 받았다 — 이미 저장됐을 수 있다 */
const isNoAnswer = (e: AppError) => e.code === 'NETWORK' || e.code === 'NO_ANSWER';
const NO_ANSWER = appError('NO_ANSWER');

const idsOf = (files: readonly Upload[]) => files.flatMap((u) => u.attachmentId ?? []);
const forgetPreviews = (files: readonly Upload[]) => {
  for (const { view } of files) if (view.previewUrl) URL.revokeObjectURL(view.previewUrl);
};

export function createChatDesk(api: ChatApi, me: string, put: PutFile = putChatFile) {
  const slots = new Map<string, Slot>();
  const listeners = new Set<() => void>();
  /** 열어 둔 입력칸. 답글이 대화를 덮고 있으면 채널의 칸은 열려 있지만 보이지 않는다(covered) */
  let viewing: readonly string[] = [];
  let covered: string | null = null;
  const composing = new Set<string>();
  let closed = false;
  let onDelivered: ((m: ChatMessage) => void) | null = null;
  let onFailure: ((f: SendFailure) => void) | null = null;
  let onRefused: ((r: UploadRefusal) => void) | null = null;
  let fileKeys = 0;

  const slotOf = ({ channelId, parentId }: Place): Slot => {
    const key = keyOf({ channelId, parentId });
    let slot = slots.get(key);
    if (!slot) {
      slot = { place: { channelId, parentId }, view: EMPTY_VIEW, files: [], items: [], busy: false, failed: null, gone: false };
      slots.set(key, slot);
    }
    return slot;
  };
  const update = (slot: Slot, patch: Partial<DeskChannel>) => {
    slot.view = { ...slot.view, ...patch };
    for (const fn of [...listeners]) fn();
  };
  const showPending = (slot: Slot) =>
    update(slot, { pending: slot.items.map(({ clientId, channelId, content, createdAt, slow, attachments }) => ({ clientId, channelId, content, createdAt, slow, attachments })) });

  /* ---------- 붙인 사진과 파일 (49-20 · 49-21) ---------- */

  const slotWith = (u: Upload) => [...slots.values()].find((slot) => slot.files.includes(u));
  const putFiles = (slot: Slot, files: readonly Upload[], patch: Partial<DeskChannel> = {}) => {
    slot.files = [...files];
    update(slot, { ...patch, files: files.map((u) => u.view) });
  };
  const dropFiles = (slot: Slot, gone: readonly Upload[]) => {
    for (const u of gone) queue.cancel(u);
    forgetPreviews(gone);
    putFiles(slot, slot.files.filter((u) => !gone.includes(u)));
  };
  const queue = createUploadQueue({
    createUpload: api.createUpload,
    put,
    changed(u) {
      const slot = slotWith(u);
      if (slot) putFiles(slot, slot.files);
    },
    refused(u, error, drop) {
      const slot = slotWith(u);
      if (!slot || closed) return;
      if (drop) dropFiles(slot, [u]);
      onRefused?.({ place: slot.place, error });
    },
  });
  const fileOf = (place: Place, key: string) => slots.get(keyOf(place))?.files.find((u) => u.view.key === key);

  const drop = (slot: Slot, item: Item) => {
    if (!slot.items.includes(item)) return;
    slot.items = slot.items.filter((i) => i !== item);
    forgetPreviews(item.files);
    showPending(slot);
  };
  /** 그 메시지가 저장됐다 — 돌려놓은 글을 비우고, 그 메시지에 이미 붙은 것을 칸에서 뺀다. 한 첨부는 한 번만 보낼 수 있다 */
  const settleField = (slot: Slot, clientId: string) => {
    const draft = settleDraft(slot.view.draft, idsOf(slot.files), clientId);
    if (draft !== slot.view.draft) update(slot, { draft });
    const sent = slot.files.filter((u) => u.sentWith === clientId);
    if (sent.length) dropFiles(slot, sent);
  };

  /** 이 메시지가 저장됐다 — 답 · 늦게 온 답 · 실시간 소식 · 다시 읽은 목록 가운데 먼저 온 것 */
  const settle = (m: ChatMessage) => {
    const slot = slots.get(keyOf(m));
    if (!slot || !m.clientId || !isDeliveryOf(m, m.clientId, me)) return;
    const item = slot.items.find((i) => i.clientId === m.clientId);
    if (item) {
      item.arrived();
      drop(slot, item);
    }
    settleField(slot, m.clientId);
  };

  /** 보낸 요청의 답. 삭제된 자리면(보냈다가 지운 것) 줄만 없앤다 */
  const answered = (slot: Slot, item: Item, m: ChatMessage) => {
    if (closed) return;
    item.arrived();
    if (!m.deleted) onDelivered?.(m);
    drop(slot, item);
    settleField(slot, item.clientId);
  };

  /** 한 메시지를 끝까지. null = 저장됨 */
  const deliver = async (slot: Slot, item: Item): Promise<{ kind: SendFailure['kind']; error: AppError } | null> => {
    let last: AppError = NO_ANSWER;
    for (const delay of [0, ...CHAT.resendDelaysMs]) {
      if (delay > 0 && (await Promise.race([wait(delay), item.done])) === 'arrived') return null;
      if (closed) return null;
      const reply = api.send({ channelId: item.channelId, content: item.content, clientId: item.clientId, parentId: item.place.parentId, attachmentIds: idsOf(item.files) }).then(
        (m) => {
          // 시간이 지나 포기한 뒤에 온 답도 도착한 것이다
          answered(slot, item, m);
          return 'arrived' as const;
        },
        (err: unknown) => normalizeError(err),
      );
      const result = await Promise.race([reply, item.done, wait(CHAT.sendTimeoutMs)]);
      if (result === 'arrived' || closed) return null;
      last = result === 'time' ? NO_ANSWER : result;
      if (!isNoAnswer(last)) return { kind: 'rejected', error: last };
    }
    return { kind: 'unconfirmed', error: last };
  };

  /** 보내지 못한 글과 뒤에 기다리던 글을, 붙인 것과 함께 차례대로 입력칸에. 한글 조합 중이면 조합이 끝난 뒤에 한다 */
  const restore = (key: string, slot: Slot) => {
    const { failed } = slot;
    if (!failed || (composing.has(key) && viewing.includes(key))) return;
    const gone = failed.error.code === 'NOT_FOUND';
    if (gone && !viewing.includes(key)) {
      forget(key);
      return onFailure?.({ ...failed, alone: false, away: true, filesOnly: false });
    }
    const back = slot.items.flatMap((i) => i.files);
    const { draft, alone, inserted } = restoreToDraft(
      slot.view.draft,
      slot.items.map((i) => ({ clientId: i.clientId, content: i.content, files: idsOf(i.files) })),
      slot.files.length > 0,
    );
    const filesOnly = slot.items.every((i) => i.content === '');
    slot.items = [];
    slot.failed = null;
    // 어느 것이 틀렸는지 서버가 알려 주지 않는다 — 돌아온 것을 모두 다시 올리게 한다
    if (failed.error.code === 'CHAT_ATTACHMENT_INVALID')
      for (const u of back) {
        u.attachmentId = null;
        u.view = { ...u.view, state: 'failed', percent: 0 };
      }
    putFiles(slot, [...back, ...slot.files], { draft, pending: [], restored: slot.view.restored + 1, inserted });
    onFailure?.({ ...failed, alone, away: !viewing.includes(key) || (key === covered && !gone), filesOnly });
  };

  /** 보낼 곳이 없어졌다 — 쓰던 글과 붙인 것, 기다리던 글을 지운다. 이미 나간 메시지는 답이 올 때까지 본다 */
  const forget = (key: string) => {
    const slot = slots.get(key);
    if (!slot) return;
    slot.gone = true;
    for (const files of [slot.files, ...slot.items.map((i) => i.files)]) {
      for (const u of files) queue.cancel(u);
      forgetPreviews(files);
    }
    slot.files = [];
    slot.items = [];
    slot.failed = null;
    slots.delete(key);
    for (const fn of [...listeners]) fn();
  };

  const pump = async (key: string, slot: Slot) => {
    if (slot.busy) return;
    slot.busy = true;
    while (slot.items.length && !slot.failed && !closed) {
      const item = slot.items[0]!;
      const failure = await deliver(slot, item);
      if (slot.gone) {
        // 보내는 사이에 채널이나 원래 메시지가 삭제됐다. 저장된 뒤에 삭제됐으면(답을 받음) 말하지 않는다
        if (failure?.error.code === 'NOT_FOUND' && !closed) onFailure?.({ place: item.place, ...failure, alone: false, away: true, filesOnly: false });
        return;
      }
      if (failure && !closed && slot.items.includes(item)) {
        slot.failed = { place: item.place, ...failure };
        restore(key, slot);
      }
    }
    slot.busy = false;
  };

  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    /** 채널 id나 원래 메시지 id로 찾는다 */
    channel: (key: string): DeskChannel => slots.get(key)?.view ?? EMPTY_VIEW,

    write(place: Place, text: string) {
      const slot = slotOf(place);
      if (slot.view.draft.text !== text) update(slot, { draft: { ...slot.view.draft, text } });
    },
    /** 이미 삭제된 메시지를 고치던 글을 입력칸 앞에 옮긴다(49-9) */
    putBack(place: Place, text: string) {
      const slot = slotOf(place);
      const { draft, inserted } = restoreToDraft(slot.view.draft, [{ clientId: '', content: text, files: [] }]);
      update(slot, { draft: { ...draft, resend: null }, restored: slot.view.restored + 1, inserted });
    },
    /** 고른 것을 붙이고 바로 올리기 시작한다. 붙이지 못한 것이 있으면 그 말을 돌려준다 */
    attach(place: Place, picked: Picked): ChatNotice | null {
      const slot = slotOf(place);
      const { take, notice } = pickAttachable(picked, slot.files.length);
      const added = take.map((file): Upload => {
        fileKeys += 1;
        const kind = fileKindOf(file.type);
        const previewUrl = kind === 'IMAGE' ? URL.createObjectURL(file) : null;
        return { channelId: place.channelId, file, attachmentId: null, sentWith: null, view: { key: `f${fileKeys}`, kind, name: file.name, size: file.size, previewUrl, state: 'waiting', percent: 0 } };
      });
      if (added.length) putFiles(slot, [...slot.files, ...added]);
      for (const u of added) queue.add(u);
      return notice;
    },
    /** [취소] · [빼기] */
    removeFile(place: Place, key: string) {
      const u = fileOf(place, key);
      if (u) dropFiles(slotOf(place), [u]);
    },
    /** [다시 시도] */
    retryFile(place: Place, key: string) {
      const u = fileOf(place, key);
      if (u?.view.state === 'failed') queue.add(u);
    },
    /** 안내 상자가 떴다(49-11) — 올리던 것과 기다리던 것이 '올리지 못했어요.'가 된다 */
    stopUploads: () => queue.stopAll(),
    /** 한글 조합 중인지 알린다 */
    setComposing(key: string, on: boolean) {
      if (on) return void composing.add(key);
      composing.delete(key);
      const slot = slots.get(key);
      if (slot) restore(key, slot);
    },
    /** 쓰던 글을 보낸다. 'sent'면 입력칸은 비었고 목록에 흐린 줄이 있다 */
    send(place: SendPlace): SendResult {
      const slot = slotOf(place);
      const { draft } = slot.view;
      const { files } = slot;
      const check = checkMessage(draft.text, files.length);
      if (check !== 'ok') return check;
      if (files.some((u) => u.view.state === 'waiting' || u.view.state === 'uploading')) return 'uploading';
      if (files.some((u) => u.view.state === 'failed')) return 'uploadFailed';
      if (files.length > CHAT_FILE.max) return 'tooManyFiles';
      if (navigator.onLine === false) return 'offline';
      let arrived: () => void = () => undefined;
      const done = new Promise<'arrived'>((resolve) => {
        arrived = () => resolve('arrived');
      });
      const clientId = clientIdFor(draft, idsOf(files), () => crypto.randomUUID());
      for (const u of files) u.sentWith = clientId;
      const item: Item = {
        clientId,
        channelId: place.channelId,
        content: normalizeMessage(draft.text),
        createdAt: new Date().toISOString(),
        slow: false,
        attachments: files.map(({ view: { key, kind, name, size, previewUrl } }) => ({ key, kind, name, size, previewUrl })),
        files,
        place,
        arrived,
        done,
      };
      slot.items = [...slot.items, item];
      slot.files = [];
      slot.view = { ...slot.view, draft: EMPTY_DRAFT, files: [] };
      showPending(slot);
      setTimeout(() => {
        if (!slot.items.includes(item)) return;
        item.slow = true;
        showPending(slot);
      }, CHAT.sendingLabelMs);
      void pump(keyOf(place), slot);
      return 'sent';
    },
    /** 실시간 소식이나 다시 읽은 목록에 내 메시지가 보였다 */
    settle,
    forget,
    /** 채널이 없어졌다 — 그 채널의 답글에 쓰던 글도 함께 지운다 */
    forgetChannel(channelId: string) {
      for (const [key, slot] of [...slots]) if (slot.place.channelId === channelId) forget(key);
    },
    /** 지금 열어 둔 입력칸. 떠났거나 덮인 칸의 실패는 토스트로 말한다 */
    view(keys: readonly string[], hidden: string | null = null) {
      const before = viewing;
      viewing = keys;
      covered = hidden;
      for (const key of before) {
        if (keys.includes(key) && key !== hidden) continue;
        composing.delete(key);
        const slot = slots.get(key);
        if (slot) restore(key, slot);
      }
    },
    /** 저장된 메시지를 받을 곳 — 열려 있는 teamChat */
    deliverTo(fn: ((m: ChatMessage) => void) | null) {
      onDelivered = fn;
    },
    /** 실패를 말할 곳. 화면을 떠난 뒤에도 쓰므로 앱에 하나뿐인 토스트로 이어야 한다 */
    reportTo(fn: (f: SendFailure) => void) {
      onFailure = fn;
    },
    /** 올리다가 거절당한 것을 말할 곳. reportTo와 같다 */
    refusalsTo(fn: (r: UploadRefusal) => void) {
      onRefused = fn;
    },
    close() {
      closed = true;
      queue.close();
      for (const slot of slots.values()) {
        forgetPreviews(slot.files);
        for (const item of slot.items) {
          forgetPreviews(item.files);
          item.arrived();
        }
      }
      slots.clear();
      onDelivered = null;
      onFailure = null;
      onRefused = null;
      for (const fn of [...listeners]) fn();
    },
  };
}

/* ---------- 회원마다 하나 ---------- */

export type MemberChat = { api: ChatApi; desk: ChatDesk; memberId: string };
const open = new WeakMap<ApolloClient, MemberChat>();

export function memberChat(client: ApolloClient, memberId: string): MemberChat {
  const now = open.get(client);
  if (now?.memberId === memberId) return now;
  now?.desk.close();
  const api = createChatApi(client, memberId);
  const mine: MemberChat = { api, desk: createChatDesk(api, memberId), memberId };
  open.set(client, mine);
  const off = client.onClearStore(async () => {
    off();
    mine.desk.close();
    if (open.get(client) === mine) open.delete(client);
  });
  return mine;
}

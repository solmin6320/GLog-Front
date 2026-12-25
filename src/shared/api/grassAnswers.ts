/**
 * 내 잔디를 담은 조회의 답 (흐름문구 43-4 · 43-5). `grassRefreshing`을 고른 조회가 서버 답을 받을 때마다 알린다.
 * 처음 연 때 · 기간을 바꾼 때 · 저절로 · [새로고침] — 어느 길로 받았든 한곳에서 안다. 화면은 조회에 필드만 넣으면 된다.
 * 캐시에 쓰기 전에 알리므로 듣는 쪽이 화면보다 먼저 안다.
 */
import { ApolloLink } from '@apollo/client';
import { Kind, visit, type DocumentNode } from 'graphql';
import { tap } from 'rxjs';

const FIELD = 'grassRefreshing';

/** refreshing: 서버가 뒤에서 새로 받는 중이라 이 답이 옛 값일 수 있다 */
export type GrassAnswer = { operationName: string; refreshing: boolean };

const asked = new WeakMap<DocumentNode, boolean>();

/** 이 조회가 `grassRefreshing`을 고르나 */
export function asksGrassRefreshing(doc: DocumentNode): boolean {
  const known = asked.get(doc);
  if (known !== undefined) return known;
  let found = false;
  visit(doc, {
    [Kind.FIELD]: (node) => {
      if (node.name.value === FIELD) found = true;
    },
  });
  asked.set(doc, found);
  return found;
}

/** 답 안에 `grassRefreshing: true`가 하나라도 있나. 이 필드는 목록 안에 없다 */
function isRefreshing(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).some(([key, v]) => (key === FIELD ? v === true : isRefreshing(v)));
}

const listeners = new Set<(a: GrassAnswer) => void>();

export const grassAnswers = {
  on(fn: (a: GrassAnswer) => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

export function createGrassAnswerLink(): ApolloLink {
  return new ApolloLink((operation, forward) => {
    if (!asksGrassRefreshing(operation.query)) return forward(operation);
    return forward(operation).pipe(
      tap((result) => {
        if (!result.data || result.errors?.length) return;
        const answer = { operationName: operation.operationName ?? '', refreshing: isRefreshing(result.data) };
        for (const fn of [...listeners]) fn(answer);
      }),
    );
  });
}

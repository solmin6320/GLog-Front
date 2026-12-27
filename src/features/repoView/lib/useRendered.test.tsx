import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RenderTimeout } from './renderClient';
import type { SafeHtmlString } from './safeHtml';
import { resetRenderedForTest, useRendered } from './useRendered';

const html = '<p>글</p>' as SafeHtmlString;
beforeEach(() => resetRenderedForTest());

/** 화면을 새로 열 때마다 */
const open = (make: () => Promise<SafeHtmlString>) => renderHook(() => useRendered('k', make)).result;

describe('useRendered', () => {
  it('시간을 넘긴 글만 기억한다', async () => {
    const make = vi.fn(() => Promise.reject(new RenderTimeout()));
    const first = open(make);
    await waitFor(() => expect(first.current).toBe('plain'));
    expect(open(make).current).toBe('plain');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('그 밖의 실패는 글자로 보이되, 다시 열면 다시 해 본다', async () => {
    const first = open(() => Promise.reject(new Error('worker')));
    await waitFor(() => expect(first.current).toBe('plain'));
    const again = open(() => Promise.resolve(html));
    expect(again.current).toBeNull();
    await waitFor(() => expect(again.current).toBe(html));
    expect(open(() => Promise.reject(new Error('x'))).current).toBe(html);
  });
});

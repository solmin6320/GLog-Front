/** 레포 정보 칸의 순수 규칙 (PR-03, 흐름문구 41-20) */
import type { GithubLanguages } from '@/shared/api/github';

/** 웹 주소에서 호스트 뒤에 보일 글자 수. 호스트는 자르지 않는다 — 앞만 보이면 다른 사이트를 진짜로 착각한다 */
const SITE_PATH_MAX = 24;

/**
 * 레포 주인이 적은 웹 주소. https이고 아이디 · 비밀번호가 섞이지 않은 것만 href가 있다.
 * 그 밖의 것(http · `https://github.com@evil.example` · 주소가 아닌 글)은 적힌 글자 그대로다.
 */
export function siteOf(raw: string | null): { text: string; href: string | null } | null {
  const text = raw?.trim();
  if (!text) return null;
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) return { text, href: null };
  const rest = `${url.pathname}${url.search}${url.hash}`.replace(/\/$/, '');
  return { text: url.host + (rest.length > SITE_PATH_MAX ? `${rest.slice(0, SITE_PATH_MAX)}…` : rest), href: url.href };
}

/** 그 레포의 릴리스 주소일 때만. 아니면 이름을 글자로만 보인다 */
export function releaseHref(url: string, nameWithOwner: string): string | null {
  const at = URL.canParse(url) ? new URL(url) : null;
  const ok = at?.origin === 'https://github.com' && !at.username && !at.password && at.pathname.toLowerCase().startsWith(`/${nameWithOwner.toLowerCase()}/releases/`);
  return ok ? at.href : null;
}

export type LanguageShare = { name: string | null; color: string | null; bytes: number; percent: string };

/** 비율(소수 한 자리)과 '그 밖'(name null) */
export function languageShares({ totalBytes, items }: GithubLanguages): LanguageShare[] {
  const shares = items.map((l): Omit<LanguageShare, 'percent'> => ({ name: l.name, color: l.color, bytes: l.bytes }));
  const rest = totalBytes - items.reduce((sum, l) => sum + l.bytes, 0);
  if (rest > 0) shares.push({ name: null, color: null, bytes: rest });
  return shares.map((l) => {
    const exact = (l.bytes / totalBytes) * 100;
    // 다른 언어가 있는데 올림해서 100%라고 쓰지 않는다
    const value = Math.min(Math.round(exact * 10) / 10, l.bytes < totalBytes ? 99.9 : 100);
    return { ...l, percent: exact < 0.1 ? '0.1% 미만' : `${value}%` };
  });
}

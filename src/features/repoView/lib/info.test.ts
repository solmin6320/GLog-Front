import { describe, expect, it } from 'vitest';
import { languageShares, releaseHref, siteOf } from './info';

describe('웹 주소 (흐름문구 41-20 ①, RI9)', () => {
  it.each([
    ['https://glog-front.vercel.app/', 'glog-front.vercel.app', 'https://glog-front.vercel.app/'],
    ['  https://a.dev/docs/  ', 'a.dev/docs', 'https://a.dev/docs/'],
    ['https://a.dev:8443/?x=1#y', 'a.dev:8443/?x=1#y', 'https://a.dev:8443/?x=1#y'],
    // 경로 24자까지는 그대로, 넘으면 자른다. 호스트는 길어도 자르지 않는다
    [`https://a.dev/${'b'.repeat(23)}`, `a.dev/${'b'.repeat(23)}`, `https://a.dev/${'b'.repeat(23)}`],
    [`https://a.dev/${'b'.repeat(24)}`, `a.dev/${'b'.repeat(23)}…`, `https://a.dev/${'b'.repeat(24)}`],
    [`https://${'long-name.'.repeat(12)}dev/x`, `${'long-name.'.repeat(12)}dev/x`, `https://${'long-name.'.repeat(12)}dev/x`],
    // 비슷하게 생긴 글자는 퓨니코드로 드러난다
    ['https://gіthub.com', 'xn--gthub-n2e.com', 'https://xn--gthub-n2e.com/'],
  ])('%s', (raw, text, href) => expect(siteOf(raw)).toEqual({ text, href }));

  it.each(['http://a.dev', 'https://github.com@evil.example', 'https://a:b@c.dev', 'javascript:alert(1)', 'data:text/html,x', 'a.dev', '//a.dev', 'https://', '우리 사이트'])(
    '%s는 글자로만',
    (raw) => expect(siteOf(raw)).toEqual({ text: raw, href: null }),
  );

  it.each([null, '', '  '])('%j는 없는 것', (raw) => expect(siteOf(raw)).toBeNull());
});

it('릴리스 주소는 그 레포의 github.com 주소만', () => {
  const nwo = 'Jiwoo/Moim';
  expect(releaseHref('https://github.com/jiwoo/moim/releases/tag/v1', nwo)).toBe('https://github.com/jiwoo/moim/releases/tag/v1');
  for (const url of [
    'https://github.com/jiwoo/other/releases/tag/v1', 'https://github.com/jiwoo/moim/../other/releases/tag/v1', 'https://github.com.evil.example/jiwoo/moim/releases/tag/v1',
    'http://github.com/jiwoo/moim/releases/tag/v1', 'https://github.com@evil.example/jiwoo/moim/releases/tag/v1', 'https://a@github.com/jiwoo/moim/releases/tag/v1', 'https://github.com/jiwoo/moim', 'javascript:alert(1)', '',
  ]) expect(releaseHref(url, nwo)).toBeNull();
});

describe('언어 비율', () => {
  const shares = (totalBytes: number, ...bytes: number[]) => languageShares({ totalBytes, items: bytes.map((b, i) => ({ name: `L${i}`, color: null, bytes: b })) }).map((l) => [l.name, l.percent]);
  it('소수 한 자리, 나머지는 그 밖(null)', () => expect(shares(1000, 612, 202, 99, 44, 21)).toEqual([['L0', '61.2%'], ['L1', '20.2%'], ['L2', '9.9%'], ['L3', '4.4%'], ['L4', '2.1%'], [null, '2.2%']]));
  it('하나뿐이면 100%', () => expect(shares(7, 7)).toEqual([['L0', '100%']]));
  it('0.1보다 작으면 0.1% 미만. 다른 것이 있으면 100%로 올림하지 않는다', () => expect(shares(100_000, 99_960, 40)).toEqual([['L0', '99.9%'], ['L1', '0.1% 미만']]));
  it('딱 0.1은 0.1%', () => expect(shares(1000, 999, 1)).toEqual([['L0', '99.9%'], ['L1', '0.1%']]));
  it('32비트를 넘는 바이트', () => expect(shares(8_000_000_000, 6_000_000_000, 2_000_000_000)).toEqual([['L0', '75%'], ['L1', '25%']]));
  it('비었으면 없다', () => expect(shares(0)).toEqual([]));
});

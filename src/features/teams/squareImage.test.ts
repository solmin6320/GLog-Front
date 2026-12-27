import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installImageCodec, type ImageCodec } from '@/test/teamImage';
import { isPickableImage, toSquareImage } from './squareImage';

/**
 * jsdom에는 그림을 여는 일과 canvas가 없어 부르는 값만 본다.
 * 방향 · 투명 · webp · 깨진 파일 · 아주 큰 그림이 실제로 어떻게 나오는지는 Chrome에서 확인했다.
 */
const file = (type: string, name = 'a') => new File(['x'], name, { type });

describe('toSquareImage', () => {
  let codec: ImageCodec;
  beforeEach(() => {
    codec = installImageCodec();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['가로', 1600, 1200, [200, 0, 1200, 1200]],
    ['세로', 600, 1000, [0, 200, 600, 600]],
    ['작은 그림', 64, 40, [12, 0, 40, 40]],
  ])('%s 그림: 흰 바탕을 먼저 칠하고 가운데 네모를 512 × 512로 그린다', async (_n, width, height, crop) => {
    codec.size = { width, height };
    await toSquareImage(file('image/png'));
    expect(codec.drawn).toEqual([
      ['fill', '#fff', 0, 0, 512, 512],
      ['draw', ...crop, 0, 0, 512, 512],
    ]);
    expect(codec.closed).toBe(1);
  });

  it.each([
    ['image/jpeg', 'image/jpeg'],
    ['image/png', 'image/png'],
    ['image/webp', 'image/png'],
  ])('%s는 %s로 만든다', async (from, to) => {
    expect((await toSquareImage(file(from))).type).toBe(to);
  });

  it('png가 1MB를 넘으면 jpg로 다시 만든다', async () => {
    codec.bytes = { 'image/png': 1024 * 1024 + 1 };
    const image = await toSquareImage(file('image/png'));
    expect(image.type).toBe('image/jpeg');
    expect(image.size).toBeLessThanOrEqual(1024 * 1024);
  });

  it('열지 못하는 파일 · 만들지 못한 그림은 TEAM_IMAGE_UNREADABLE', async () => {
    codec.opens = false;
    await expect(toSquareImage(file('image/png'))).rejects.toMatchObject({ code: 'TEAM_IMAGE_UNREADABLE' });
    codec.opens = true;
    codec.encodes = false;
    await expect(toSquareImage(file('image/png'))).rejects.toMatchObject({ code: 'TEAM_IMAGE_UNREADABLE' });
    expect(codec.closed).toBe(1);
  });

  it('고를 수 있는 것은 png · jpg · webp뿐이다', () => {
    expect(['image/png', 'image/jpeg', 'image/webp'].every((t) => isPickableImage(file(t)))).toBe(true);
    expect(['image/gif', 'image/svg+xml', 'image/heic', 'application/pdf', ''].some((t) => isPickableImage(file(t)))).toBe(false);
  });
});

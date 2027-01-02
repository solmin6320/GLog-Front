/**
 * 뜻이 있는 선 · 아이콘의 색은 쓰는 바탕 모두에서 3:1 이상 (M-16, 사용자 결정 2027-01-02).
 * tokens.css를 글자로 읽는다(hover.test.ts와 같은 방식)
 */
async function readTokens(): Promise<(name: string) => string> {
  const fsModule = 'node:fs';
  const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
  const css = readFileSync('src/shared/styles/tokens.css', 'utf8');
  return (name) => {
    const hex = new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
    if (!hex) throw new Error(`토큰 없음: --${name}`);
    return hex;
  };
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

it('재는 법이 맞다: 흰색과 검은색은 21:1', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
});

it.each(['line-input', 'ink-4'].flatMap((line) => ['surface', 'canvas', 'green-tint'].map((bg) => [line, bg] as const)))('--%s는 --%s 위에서 3:1 이상', async (line, bg) => {
  const hexOf = await readTokens();
  expect(contrast(hexOf(line), hexOf(bg))).toBeGreaterThanOrEqual(3);
});

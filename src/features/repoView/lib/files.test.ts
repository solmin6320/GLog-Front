import { describe, expect, it } from 'vitest';
import { fileViewOf, sizeLabel } from './files';

describe('fileViewOf (흐름문구 41-7 고르는 차례)', () => {
  it.each([
    ['a.PNG', 'image'], ['logo.svg', 'image'], ['a.pdf', 'binary'], ['app.jar', 'binary'], ['f.woff2', 'binary'], ['README.md', 'markdown'], ['a.Markdown', 'markdown'],
    ['NOTES.txt', 'plain'], ['README.rst', 'plain'], ['README', 'plain'], ['LICENSE', 'code'], ['.gitignore', 'code'], ['a.unknown', 'code'], ['constructor', 'code'], ['a.constructor', 'code'],
  ])('%s → %s', (name, kind) => {
    expect(fileViewOf(name).kind).toBe(kind);
  });
  it.each([['App.tsx', 'typescript'], ['Dockerfile', 'dockerfile'], ['.env', 'properties'], ['A.java', 'java'], ['LICENSE', null], ['a.toString', null], ['toString', null]])('%s 언어 %s', (name, language) => {
    expect(fileViewOf(name)).toEqual({ kind: 'code', language });
  });
});

describe('sizeLabel (41-5)', () => {
  it.each([[0, '0B'], [820, '820B'], [1023, '1023B'], [1024, '1KB'], [12_300, '12KB'], [1_048_575, '1.0MB'], [1_048_576, '1.0MB'], [1_468_006, '1.4MB']])('%i → %s', (n, label) => {
    expect(sizeLabel(n)).toBe(label);
  });
});

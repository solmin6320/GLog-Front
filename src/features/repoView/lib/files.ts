import { languageFor } from './languages';

/** 41-7 '고르는 차례': 이미지 확장자 → 잘 알려진 이진 확장자 → 나머지는 받아 본다 */
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']);
const BINARY = new Set(
  (
    'pdf doc docx xls xlsx ppt pptx hwp hwpx ' +
    'zip jar war ear aar gz tgz tar bz2 xz 7z rar iso dmg apk aab ipa ' +
    'exe dll so dylib class o a lib pyc wasm bin ' +
    'woff woff2 ttf otf eot ' +
    'mp4 m4v mov avi mkv webm mp3 m4a wav ogg flac aac ' +
    'bmp ico tif tiff psd heic avif ' +
    'sqlite sqlite3 db jks keystore p12 pfx'
  ).split(' '),
);
const MARKDOWN = new Set(['md', 'markdown']);
/** 글자로 그린 표가 어긋나지 않게 고정폭 글자 그대로 보이는 것 (시각규격 28절 4항) */
const PLAIN = new Set(['txt', 'rst']);

/** 확장자(소문자). 점으로 시작하는 이름(.gitignore)과 점이 없는 이름은 '' */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export type FileView = { kind: 'image' } | { kind: 'binary' } | { kind: 'markdown' } | { kind: 'plain' } | { kind: 'code'; language: string | null };

export function fileViewOf(name: string): FileView {
  const ext = extensionOf(name);
  if (IMAGE.has(ext)) return { kind: 'image' };
  if (BINARY.has(ext)) return { kind: 'binary' };
  if (MARKDOWN.has(ext)) return { kind: 'markdown' };
  if (PLAIN.has(ext) || /^readme$/i.test(name)) return { kind: 'plain' };
  return { kind: 'code', language: languageFor(name, ext) };
}

/** 1024로 나눠 820B · 12KB · 1.4MB — MB만 소수 한 자리 (41-5) */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  const kb = Math.round(bytes / 1024);
  return kb < 1024 ? `${kb}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

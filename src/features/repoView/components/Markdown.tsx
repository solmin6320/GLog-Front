import { type MouseEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { contentLabel } from '../copy';
import { reservePlaces, useImageSizes } from '../lib/imageSizes';
import type { LinkContext } from '../lib/links';
import { HEADING_ID, markOf, setMark } from '../lib/marks';
import { render } from '../lib/renderClient';
import { type SafeHtmlString, safeMarkdown } from '../lib/safeHtml';
import { useRendered } from '../lib/useRendered';
import { SafeHtml } from './SafeHtml';
import { ArticleSkeleton } from './Skeletons';
import s from '../repoView.module.css';

/**
 * 원문이 이보다 크면 변환하지 않고 글자 그대로 보인다. 글자 수가 아니라 받은 바이트 수로 센다(파일 크기 판정과 같다).
 * 변환은 작업자가 하지만 정리하고 화면에 넣는 일은 화면이 멈춘 채 한다 — PC에서 256KB는 1.4초까지, 100KB도 4배 느린 기기에서는 1초를 넘는다.
 * README는 100KB에서 잘려 오므로 걸리지 않는다
 */
export const MARKDOWN_MAX_BYTES = 128 * 1024;

type Source = { docKey: string; text: string; context: LinkContext };

/** 보일 준비가 끝나기 전에는 null */
function useMarkdown({ docKey, text, context }: Source) {
  // 결과에는 링크 주소가 들어 있으므로 주소를 정하는 값도 열쇠다 — 기본 브랜치를 모르고 만든 결과를 안 뒤에 다시 쓰지 않는다
  const { place, repo, defaultBranch } = context;
  const html = useRendered(`md:${docKey}:${JSON.stringify([place.userId, place.org, repo, defaultBranch])}`, async () => {
    // 쓴 사람이 코드 자리 표시를 흉내 낼 수 없게 부를 때마다 다른 글자
    const mark = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('');
    return safeMarkdown(await render({ kind: 'markdown', text, mark }), mark, context);
  });
  // 그림의 크기를 읽는 동안(0.5초까지)도 뼈대를 둔다 — 그림이 온 뒤 글이 밀리지 않게
  const sized = useImageSizes(html === 'plain' ? null : html);
  return sized ? html : null;
}

/** README와 마크다운 파일 (흐름문구 41-10). 변환하지 못하면 쓴 글자 그대로 보인다 */
export function Markdown({ fileName, ...source }: Source & { fileName: string }) {
  const html = useMarkdown(source);
  if (html === null) return <ArticleSkeleton />;
  if (html === 'plain') return <PlainText text={source.text} />;
  return <Article html={html} fileName={fileName} />;
}

/** 화면에 붙이지 않고 먼저 만든다. 그 뒤 같은 것을 그리면 뼈대 없이 바로 나온다 (41-21 ④) */
export function PrepareMarkdown({ onReady, ...source }: Source & { onReady: () => void }) {
  const ready = useMarkdown(source) !== null;
  useEffect(() => {
    if (ready) onReady();
  }, [ready, onReady]);
  return null;
}

export function PlainText({ text }: { text: string }) {
  return <pre className={s.plainText}>{text}</pre>;
}

/** 넘치는 표 · 코드만 Tab으로 들어가 화살표로 밀 수 있게 한다 (41-11) */
function useScrollableBoxes(root: { current: HTMLElement | null }, html: string, label: string) {
  useEffect(() => {
    const boxes = [...(root.current?.querySelectorAll<HTMLElement>('[data-scroll]') ?? [])];
    if (!boxes.length) return;
    const check = () => {
      const wide = boxes.map((box) => box.scrollWidth > box.clientWidth + 1);
      boxes.forEach((box, i) => {
        if (wide[i]) {
          box.tabIndex = 0;
          box.setAttribute('role', 'region');
          box.setAttribute('aria-label', label);
        } else if (box !== document.activeElement) for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
      });
    };
    check();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', check);
      return () => window.removeEventListener('resize', check);
    }
    const observer = new ResizeObserver(check);
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [root, html, label]);
}

function Article({ html, fileName }: { html: SafeHtmlString; fileName: string }) {
  const root = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { hash, key } = useLocation();
  useScrollableBoxes(root, html, contentLabel(fileName));
  // 그리기 전에 자리를 잡는다. 아래 `#제목` 옮기기보다도 먼저다
  useLayoutEffect(() => (root.current ? reservePlaces(root.current) : undefined), [html]);

  // `#제목`으로 온 때 한 번만 옮긴다. 뒤로 가기로 돌아온 칸은 보던 자리 그대로 둔다
  useEffect(() => {
    if (!hash || markOf(key).landed) return;
    let slug: string;
    try {
      slug = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const heading = document.getElementById(`${HEADING_ID}${slug}`);
    if (!heading || !root.current?.contains(heading)) return;
    setMark(key, { landed: true });
    heading.tabIndex = -1;
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  }, [hash, key, html]);

  // 사이트 안 링크는 화면을 새로 받지 않고 옮긴다. 새 탭 · 새 창으로 여는 누름은 브라우저에 맡긴다
  const onClick = (e: MouseEvent) => {
    const href = (e.target as Element).closest('a')?.getAttribute('href');
    if (!href || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!href.startsWith('#') && !href.startsWith('/profile/')) return;
    e.preventDefault();
    if (href.startsWith('#')) void navigate({ hash: href }, { preventScrollReset: true });
    else void navigate(href);
  };
  return (
    // 누름은 안쪽 링크가 받는다. 키보드 Enter도 링크의 click으로 온다
    <div onClick={onClick}>
      <SafeHtml ref={root} as="div" className={`${s.md} ${s.paint}`} html={html} />
    </div>
  );
}

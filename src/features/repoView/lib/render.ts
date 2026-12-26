/**
 * 마크다운 → HTML, 코드 → 색칠한 HTML. 작업자(render.worker.ts) 안에서 돈다 — 화면이 멈추지 않는다.
 * 여기서 나온 HTML은 **아직 믿지 않는 글자**다. 화면에 넣기 전에 반드시 safeHtml.ts를 거친다 (흐름문구 41-10).
 */
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import dart from 'highlight.js/lib/languages/dart';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import gradle from 'highlight.js/lib/languages/gradle';
import graphql from 'highlight.js/lib/languages/graphql';
import groovy from 'highlight.js/lib/languages/groovy';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import makefile from 'highlight.js/lib/languages/makefile';
import php from 'highlight.js/lib/languages/php';
import properties from 'highlight.js/lib/languages/properties';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import scss from 'highlight.js/lib/languages/scss';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { Marked } from 'marked';

export type RenderJob = { kind: 'markdown'; text: string; mark: string } | { kind: 'code'; text: string; language: string };
/** codes: 색칠한 코드 상자. html의 `<pre data-code="{mark}-{차례}">` 자리에 들어간다 */
export type RenderResult = { html: string; codes: string[] };

const LANGUAGES = {
  bash, c, cpp, csharp, css, dart, diff, dockerfile, go, gradle, graphql, groovy, ini, java, javascript, json, kotlin, makefile, php,
  properties, python, ruby, rust, scss, sql, swift, typescript, xml, yaml,
};
for (const [name, language] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, language);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 모르는 언어는 색 없이 글자만. 이름으로 고르기만 하고 짐작(highlightAuto)하지 않는다.
 * JS · TS는 대문자로 시작하는 이름을 쓰는 자리까지 모두 `title class_`로 준다. 선언과 쓰임을 가르지 못하므로
 * 굵게 하지 않게 이름을 바꾼다 (시각규격 28절 5항 '가르지 못하면 굵게를 쓰지 않는다')
 */
function color(text: string, language: string | undefined): string {
  if (!language || !hljs.getLanguage(language)) return escapeHtml(text);
  const html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
  return /^(?:javascript|typescript|[cm]?[jt]s|[jt]sx)$/i.test(language) ? html.replaceAll('"hljs-title class_"', '"hljs-type"') : html;
}

/** 던지면(너무 깊게 겹친 글 등) 부르는 쪽이 글자 그대로 보인다 */
export function runRender(job: RenderJob): RenderResult {
  if (job.kind === 'code') return { html: color(job.text, job.language), codes: [] };
  const codes: string[] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      code({ text, lang }) {
        codes.push(color(text, /^[^\s{,:]+/.exec(lang ?? '')?.[0]));
        return `<pre data-code="${job.mark}-${codes.length - 1}"></pre>\n`;
      },
    },
  });
  return { html: marked.parse(job.text, { async: false }), codes };
}

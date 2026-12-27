/**
 * 파일 이름 → highlight.js 언어 이름. 문법 파일은 여기서 부르지 않는다(render.ts가 부른다) — 화면 묶음을 가볍게 둔다.
 * 여기 없는 언어는 색 없이 글자만 보인다 (흐름문구 41-7 '색칠은 덤이다')
 */
const BY_EXTENSION: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'typescript',
  json: 'json', jsonc: 'json', webmanifest: 'json',
  html: 'xml', htm: 'xml', xml: 'xml', xhtml: 'xml', vue: 'xml', svelte: 'xml', jsp: 'xml', plist: 'xml',
  css: 'css', scss: 'scss',
  java: 'java', kt: 'kotlin', kts: 'kotlin', groovy: 'groovy', gradle: 'gradle',
  py: 'python', rb: 'ruby', php: 'php', go: 'go', rs: 'rust', swift: 'swift', dart: 'dart',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', cs: 'csharp',
  sql: 'sql', graphql: 'graphql', graphqls: 'graphql', gql: 'graphql',
  sh: 'bash', bash: 'bash', zsh: 'bash',
  yml: 'yaml', yaml: 'yaml', properties: 'properties', ini: 'ini', toml: 'ini', env: 'properties',
  diff: 'diff', patch: 'diff', mk: 'makefile', dockerfile: 'dockerfile',
};

const BY_NAME: Record<string, string> = {
  dockerfile: 'dockerfile', makefile: 'makefile', gemfile: 'ruby', rakefile: 'ruby', jenkinsfile: 'groovy', gradlew: 'bash',
  '.bashrc': 'bash', '.zshrc': 'bash', '.gitconfig': 'ini', '.editorconfig': 'ini', '.npmrc': 'ini', '.babelrc': 'json', '.prettierrc': 'json', '.env': 'properties',
};

export function languageFor(name: string, ext: string): string | null {
  const lower = name.toLowerCase();
  if (Object.hasOwn(BY_NAME, lower)) return BY_NAME[lower]!;
  return Object.hasOwn(BY_EXTENSION, ext) ? BY_EXTENSION[ext]! : null;
}

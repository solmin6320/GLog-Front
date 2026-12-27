/**
 * 테스트용 가짜 GitHub (PR-03). api.github.com · raw.githubusercontent.com 요청을 받아 적고, 등록한 답을 준다.
 * 실제 GitHub는 부르지 않는다. 등록하지 않은 주소는 404다. 부르면 안 되는 테스트는 `calls`가 비었는지 본다.
 *
 *   const github = installGithub({ api: { '/repos/a/b/commits/HEAD': () => new HttpResponse(SHA) } });
 */
import { http, HttpResponse } from 'msw';
import { server } from './server';

type Reply = () => Response | Promise<Response>;
export type GithubCall = { host: 'api' | 'raw'; method: string; path: string; authorization: string | null; credentials: string };

export function installGithub(replies: { api?: Record<string, Reply>; raw?: Record<string, Reply> } = {}) {
  const table = { api: { ...replies.api }, raw: { ...replies.raw } };
  const calls: GithubCall[] = [];
  const answer = (host: 'api' | 'raw') =>
    async ({ request }: { request: Request }) => {
      const url = new URL(request.url);
      const path = url.pathname + url.search;
      calls.push({ host, method: request.method, path, authorization: request.headers.get('authorization'), credentials: request.credentials });
      const reply = table[host][path];
      return reply ? reply() : HttpResponse.json({ message: 'Not Found' }, { status: 404 });
    };
  server.use(http.all('https://api.github.com/*', answer('api')), http.all('https://raw.githubusercontent.com/*', answer('raw')));
  return { calls, api: table.api, raw: table.raw, count: (host?: 'api' | 'raw') => calls.filter((c) => !host || c.host === host).length };
}

/** git/trees 응답 */
export const treeOf = (nodes: { path: string; type?: 'blob' | 'tree' | 'commit'; mode?: string; size?: number }[], truncated = false) => () =>
  HttpResponse.json({ tree: nodes.map((n) => ({ type: 'blob', mode: '100644', ...n })), truncated });

export const limited = (headers: Record<string, string>, status = 403) => () => new HttpResponse('{}', { status, headers });

/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/**
 * 로컬 브리지 모드 전용 로그인. GitHub OAuth 키 없이 개발용 회원으로 들어간다.
 * 백엔드가 발급하는 것과 같은 일회용 코드(43자, Redis authcode:{code}, TTL 60초)를 직접 만들어 콜백으로 보낸다.
 * 개발 서버(serve)에서만 붙는다 — 빌드 결과에는 없다.
 */
function devLogin(): Plugin {
  return {
    name: 'glog-dev-login',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev-login', (req, res) => {
        const memberId = /^\d+$/.test(new URL(req.url ?? '', 'http://x').searchParams.get('member') ?? '') ? new URL(req.url ?? '', 'http://x').searchParams.get('member')! : '1';
        const code = randomBytes(32).toString('base64url');
        execFile('docker', ['exec', 'jandilog-redis', 'redis-cli', 'SET', `authcode:${code}`, memberId, 'EX', '60'], (err) => {
          if (err) {
            res.statusCode = 502;
            res.end('dev-login: Redis 컨테이너(jandilog-redis)에 코드를 넣지 못했어요. docker compose up -d 를 확인하세요.');
            return;
          }
          res.statusCode = 302;
          res.setHeader('Location', `/auth/callback?code=${code}`);
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devLogin()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // bridge 모드: 백엔드 GraphQL을 같은 출처로 받는다 (VITE_BRIDGE_ORIGIN, 기본 http://localhost:8080)
    proxy: {
      '/__backend': {
        target: process.env.VITE_BRIDGE_ORIGIN || 'http://localhost:8080',
        changeOrigin: true,
        // 팀 채팅의 실시간 연결(/__backend/ws)도 같은 길로 간다
        ws: true,
        // 백엔드 CORS는 WEB_BASE_URL(기본 5173) 한 곳만 허용한다 — 개발 서버 포트가 달라도 통과하게 맞춘다
        headers: { origin: process.env.VITE_BRIDGE_WEB_ORIGIN || 'http://localhost:5180' },
        rewrite: (path) => path.replace(/^\/__backend/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    env: {
      VITE_API_MODE: 'bridge',
      VITE_API_ORIGIN: 'http://localhost',
    },
    restoreMocks: true,
    // 테스트 하나의 시간 제한 5초 → 15초 (2026-12-12 측정, 994건). 직렬로 돌리면 가장 긴 시나리오가 2.35초다.
    // 전체 병렬(워커 11) + PC 부하에서는 같은 테스트가 2~9배 늘어(0.41 → 3.55초, 1.27 → 5.09초) 5초를 넘는 테스트가
    // 실행마다 바뀌었다(3초 넘는 후보 13파일 42건) — 테스트별로 골라 늘리면 다음 실행의 새 후보를 막지 못한다.
    // 정말 멈춘 테스트는 15초에 똑같이 실패한다.
    testTimeout: 15_000,
  },
});

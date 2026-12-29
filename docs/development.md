# 개발 가이드 (GLog-Front)

동아리 회원이 매주 GitHub 잔디와 기록글로 활동을 인증하고, 팀 · 경고 · 벌칙 · 면제를 관리하는 **잔디로그의 웹 프론트엔드**입니다.

- React 19 · TypeScript · React Router 7 · Apollo Client 4 (GraphQL) · CSS Modules · Vite
- 배포: **Vercel**(`vercel.json`). 운영 빌드의 브라우저는 백엔드 GraphQL(`${VITE_BRIDGE_ORIGIN}/graphql`)을 **직접** 부릅니다(CORS). Vercel 리라이트로 넘기면 백엔드 앞단의 IP별 빈도 제한을 모든 사용자가 Vercel IP 하나로 나눠 쓰게 되어서입니다. 개발 서버와 테스트는 같은 출처 `/__backend/*` 프록시를 씁니다.
- 화면은 프론트 계약(`docs/api/schema.graphql`)으로 묻고, **브리지**(`src/mocks/bridge/operations.ts`의 `BRIDGED`)가 이를 백엔드 GraphQL 호출로 바꿔 부른 뒤 화면 계약 모양으로 되돌립니다. 브리지에 없는 연산은 `NOT_AVAILABLE`("아직 서버에 연결되지 않은 기능이에요. 저장되지 않았어요.", `src/domain/messages.ts`)로 막습니다.
- 예전의 목 모드(MSW 워커 · DevToolbar · 페르소나 · `VITE_API_MODE=mock`)는 지웠습니다(`docs/handoff-2026-10-30.md` 6절). MSW는 **테스트에서만** 가짜 백엔드로 씁니다.

## 프로젝트 목적

GitHub(꾸준함: 잔디로 매일의 개발 확인)와 Slack(기록: 팀이 함께 보는 공간에 경험과 해결 과정을 남김)을 참고했다. 사용자가 여러 사이트를 돌아다니지 않고 한 사이트에서 자주 쓰는 기능을 쓰게 하는 것이 목표다. 기능을 더하거나 바꿀 때 이 목적으로 판단한다.

## 빠르게 시작하기

Node 24 · npm 11이 필요합니다(`.nvmrc`).

> **Windows**: 작업 폴더를 **대문자 드라이브 경로**(`D:\…`)로 엽니다. 소문자(`d:\…`)로 열면 Vitest가 모든 테스트 파일에서 "failed to find the runner"로 실패합니다(QA 2026-12-05 5-1). 터미널 · 에디터가 경로를 소문자로 바꿔 열었다면 `cd D:\...`로 다시 들어갑니다.

로컬 개발은 백엔드(GLog-Backend)를 같이 띄워 브리지로 붙습니다.

```bash
# 1) 백엔드 (JDK 21, 백엔드 저장소의 .env 필요)
cd ../GLog-Backend && docker compose up -d && ./gradlew bootRun
docker exec -i jandilog-postgres psql -U jandilog -d jandilog -v ON_ERROR_STOP=1 < ../GLog-Front/scripts/dev-seed.sql

# 2) 프론트
cp .env.example .env.local    # VITE_DEV_LOGIN=1 을 켜면 GitHub 없이 로그인
npm ci
npm run dev -- --port 5180    # 백엔드 CORS 허용 출처에 맞춘 포트(vite.config.ts 프록시 참고)
```

> **시드**: `scripts/dev-seed.sql`은 PostgreSQL용입니다. 백엔드를 한 번 띄워 Flyway가 테이블을 만든 뒤 실행합니다. 관리자 회원(id 1)과 팀 1개(초대코드 `GLOGDEV1`)를 넣고, 다음 가입 · 팀 생성의 id가 겹치지 않도록 IDENTITY 시퀀스를 옮깁니다. 여러 번 실행해도 결과는 같습니다.

- 개발 서버(와 테스트)에서는 브리지가 같은 출처 `/__backend/graphql`로 묻고, 개발 서버가 이를 `VITE_BRIDGE_ORIGIN`(기본 `http://localhost:8080`)으로 프록시합니다(`vite.config.ts`). 로컬 백엔드 CORS가 `WEB_BASE_URL` 하나만 허용해서 직접 호출 대신 프록시를 씁니다(운영 빌드만 직접 호출, `src/mocks/bridge/backend.ts`). 프록시 설정은 **셸 환경 변수**(`process.env`)로만 읽으므로, 바꿀 때는 `VITE_BRIDGE_ORIGIN=… npm run dev`처럼 줍니다. `.env.local` 값은 브라우저 코드(로그인 시작 주소)에만 쓰입니다.
- `VITE_DEV_LOGIN=1`이면 로그인 버튼이 `/__dev-login`으로 가서 GitHub OAuth 없이 시드 회원(기본 id 1, `?member=2`처럼 바꿈)으로 들어갑니다. 개발 서버 전용이고 빌드 결과에는 없습니다. Redis 컨테이너 `jandilog-redis`가 떠 있어야 합니다.
- GitHub 로그인은 `crypto.subtle`을 쓰므로 https나 `localhost`에서만 됩니다. 휴대폰에서 `http://192.168.…`로 열면 로그인 실패 화면이 나오니 `VITE_DEV_LOGIN=1`을 씁니다.
- 브리지로 옮길 연산이 생기면 `BRIDGED`에 한 줄을 더하고, 테스트용 백엔드 스키마(`src/test/backend-schema.graphqls`)도 배포 백엔드와 맞춥니다.

## 스크립트

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 (브리지 + `/__backend` 프록시) |
| `npm run build` | 타입 검사 + 프로덕션 빌드 (`dist/`) |
| `npm run preview` | 빌드 결과 미리 보기 |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run lint` | ESLint (화면 → 브리지 · fetch · Apollo 링크 직접 사용 금지 규칙 포함) |
| `npm test` · `npm run test:watch` | Vitest (jsdom + Testing Library + msw/node 가짜 백엔드) |
| `npm run test:tz` | 테스트를 `UTC` · `Asia/Seoul` · `America/Los_Angeles`에서 세 번 |
| `npm run codegen` | `docs/api/schema.graphql` + 연산 문서 → `src/gql/` 타입 생성 |
| `npm run codegen:check` | 생성 타입이 최신인지 확인 (CI). 생성 파일은 `.gitattributes`로 LF 고정(QA 5-3) |
| `npm run check` | typecheck + lint + test + codegen:check |

CI(`.github/workflows/ci.yml`)는 PR마다 `npm ci` → typecheck → lint → test:tz → codegen:check → build를 돌립니다. `main`에 머지되면 CI가 통과한 뒤 Vercel 운영(https://glog-front.vercel.app)에 자동 배포합니다(deploy 작업, 2026-12-08).

## 환경 변수

`.env.example`을 `.env.local`로 복사해서 씁니다. 모두 선택입니다. 비밀 값은 없습니다.

| 변수 | 값 | 기본 | 설명 |
|---|---|---|---|
| `VITE_API_MODE` | `bridge` \| `real` | `bridge` | `real`이 아니면 모두 bridge(`src/shared/config/env.ts`). `real`은 백엔드가 화면 계약을 그대로 줄 때용(아직 없음) |
| `VITE_BRIDGE_ORIGIN` | 예: `http://localhost:8080` | `http://localhost:8080` | 백엔드 출처. GitHub 로그인 시작 주소(브라우저) · 운영 빌드의 GraphQL 직접 호출 주소(`/graphql`을 붙임) · 개발 서버 프록시 대상(셸 환경 변수로만). Vercel에서는 운영 백엔드 출처이고, `vercel.json` CSP `connect-src`에도 같은 출처가 있어야 합니다(팀 채팅의 실시간 연결 `/ws`에 쓰는 `wss://` 출처도 함께) |
| `VITE_DEV_LOGIN` | `1` | 꺼짐 | 개발 서버에서 GitHub 없이 시드 회원으로 로그인(`/__dev-login`) |
| `VITE_BRIDGE_WEB_ORIGIN` | 예: `http://localhost:5180` | `http://localhost:5180` | 셸 환경 변수로만. 개발 서버 프록시가 백엔드에 보내는 `Origin`(백엔드 CORS 허용 출처와 맞춤) |
| `VITE_API_ORIGIN` | 예: `https://api.example.com` | 빈 값 | `real` 모드의 백엔드 출처(아직 쓰지 않음) |

## 폴더 한눈에 보기

```
src/
  app/        진입점 · 프로바이더 · 라우터(라우트 트리 전체)
  layouts/    RootLayout · BareLayout · AppLayout(헤더 · 헤더 검색 · 드로어) · AdminLayout
  guards/     로그인 · 승인 · 관리자 · 팀장 가드
  features/   화면 영역별 코드 (auth · home · activity · teams · posts · notices · profile · repoView · orgView · admin · errors)
  session/    세션(me · clock) 컨텍스트
  domain/     웹 · 앱이 같이 쓸 수 있는 순수 TS (배지 · 문구 · 배너 규칙)
  shared/     공통 UI(ui/) · Apollo · 오류 정규화(api/) · 경로 · 날짜 · 검증(lib/) · 토큰 CSS(styles/)
  gql/        codegen 결과 (손대지 않음, 커밋함)
  mocks/      bridge/ — 화면 연산 → 백엔드 GraphQL 변환(BRIDGED) · 전송
  test/       테스트 준비(setup) · 하네스(renderRoute) · 가짜 백엔드(backend.ts · backend-schema.graphqls) · 가짜 GitHub(github.ts) · 픽스처
```

자세한 구조 · 의존 방향 · 규칙은 [`docs/02-design.md`](02-design.md)에 있습니다.

## 실제 백엔드로 바꾸기 (real 모드)

설계서 11장 체크리스트입니다. 지금 배포는 bridge이고, 아래는 백엔드가 화면 계약을 그대로 줄 때의 일입니다.

1. `docs/api/schema.graphql`을 백엔드 SDL로 교체하고 `npm run codegen`이 통과하는지 확인합니다. 실패하면 계약이 어긋난 것입니다.
2. `VITE_API_MODE=real`, `VITE_API_ORIGIN=<백엔드 출처>`로 빌드합니다.
3. 백엔드 CORS에 프론트 출처를 허용하고, GitHub OAuth 콜백이 프론트 `/auth/callback?code=…`로 돌아오게 맞춥니다.

## 테스트 쓰기

```tsx
import { screen } from '@testing-library/react';
import { backend } from '@/test/backend';
import { renderRoute } from '@/test/render';

it('ACC-TM05-01 팀원이 현황판을 본다', async () => {
  backend.on('myTeams', () => [/* 백엔드 스키마 모양 */]);
  renderRoute('/teams/1', { as: 'plain' });
  expect(await screen.findByRole('heading', { name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
});
```

- 화면 테스트는 실제 브리지 전송을 타고, 백엔드 GraphQL 요청만 msw/node 가짜 백엔드(`src/test/backend.ts`)가 받습니다. 응답은 **백엔드 스키마 모양**으로 줍니다. 브리지가 배포 백엔드에 없는 필드를 쓰면 `backend-schema.graphqls` 검증에서 먼저 실패합니다.
- `renderRoute(path, { as, now })`: 실제 라우트 트리 + Apollo + 세션. `as`는 테스트 페르소나(`src/test/personas.ts`, 기본 `member`), `null`이면 비로그인.
- 테스트마다 localStorage와 가짜 백엔드 응답이 기본값으로 돌아갑니다. 등록하지 않은 요청은 실패합니다.
- 테스트 이름에 수용 기준 번호(`ACC-*`)나 QA 항목 번호를 적습니다.

## 문서

### 명세는 공용 폴더 하나만 본다

기능 · 화면 · 데이터 · 디자인 규칙은 **백엔드와 함께 보는 공용 명세 폴더 하나**가 기준입니다(2026-12-08 사용자 결정). 이 저장소에는 명세 사본을 두지 않습니다.

- 원본: `D:\GLog-specs\`. 로컬에서는 `docs/명세서/` 연결 폴더(junction, git에 올리지 않음)로 엽니다. 백엔드 저장소의 `docs/`도 같은 폴더를 가리킵니다.
- 파일: 기능명세서 · DB명세서 · 화면설계서 · 화면정의서(웹 배포본) · 디자인_시각규격 · 디자인_흐름문구 · 디자인_페르소나유스케이스 · 전체 문서(자동 묶음, 손으로 고치지 않음).
- 고치는 사람: 기능명세서 · DB명세서 · 화면설계서는 백엔드 PM, 화면정의서 · 디자인 문서는 프론트. 상대 몫은 고칠 문장을 상대에게 보냅니다. 고친 뒤 그 폴더에서 `python _build.py`.
- 예전 요구사항 정의서(`docs/01-requirements.md`)와 분석 문서(`docs/analysis/A1~A5`)는 지웠습니다(기능명세서 v1.9 기준이라 지금 명세와 달랐음). 코드 주석의 "요구사항 n-n" · "A1~A5"는 이 옛 문서를 가리키며, 내용은 git 이력(`8a97ac3`)에서 볼 수 있습니다. 규칙의 기준은 위 공용 명세입니다.

### 이 저장소의 문서 (코드를 어떻게 짜는지)

| 문서 | 내용 |
|---|---|
| [`docs/02-design.md`](02-design.md) | 설계서 — 기술 스택 · 폴더 · 데이터 계층 · 목 · 테스트 · 배포 |
| [`docs/03-implementation-contracts.md`](03-implementation-contracts.md) | 구현 계약서 — 모듈별 export 이름과 시그니처 |
| [`docs/api/schema.graphql`](api/schema.graphql) | API 계약(GraphQL SDL) — 목과 실서버의 공통 계약 |
| [`docs/design/`](design/) | 목업 v2 스크린샷과 참고 CSS · JS |

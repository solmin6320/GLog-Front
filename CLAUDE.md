# 잔디로그 웹 프론트엔드 (GLog-Front)

리포: https://github.com/solmin6320/GLog-Front · 운영: https://glog-front.vercel.app
스택: React 19 · TypeScript 5.9 · React Router 7 · Apollo Client 4 · CSS Modules · Vite 7 · Vitest 4 · MSW(테스트 전용) · GraphQL Codegen. Node 24 · npm 11.
실행 방법 · 환경 변수 · 테스트 작성법은 `docs/development.md`, 폴더와 의존 방향은 `docs/02-design.md`에 있다. 여기에는 어기기 쉬운 것만 적는다.

## 철칙

1. 모든 대화 · 질문 · 주석 · 커밋 메시지는 **한국어**, 파일은 UTF-8.
2. **지어내거나 추측하지 않는다.** 근거(명세 · 코드 · 실측)가 있어야 한다. 모르거나 명세에 없는 규칙이 필요하면 사용자에게 선택형으로 먼저 묻는다.
3. **동일성 4가지**를 지킨다: 화면끼리, 디자인과 구현, 프론트와 백엔드 데이터, 문서와 구현.
4. PC만 보지 않는다. 폭 **1280 · 1024 · 768 · 375 · 320**과 터치 · 키보드를 함께 확인한다.
5. 새 화면이나 모양은 시안을 사용자에게 먼저 보이고, 구현은 디자인 대조를 거친다.
6. **main에 직접 push하지 않는다.** PR의 머지는 사용자가 한다. main에 머지되면 CI 통과 뒤 바로 운영에 배포된다.
7. 비밀 값은 커밋하지 않는다.

## 명세 (정본은 저장소 밖)

- 백엔드와 함께 쓰는 `D:/GLog-specs` 하나만 본다. `docs/명세서/`는 그 폴더로 가는 연결이고 git에 올리지 않는다. 이 저장소의 `docs/`와 다르면 **공용 명세가 우선**이다.
- 고치는 사람: 화면정의서 · 디자인_시각규격 · 디자인_흐름문구 · 디자인_페르소나유스케이스 = 프론트. 기능명세서 · DB명세서 · 화면설계서 · `_build.py`와 묶음 = 백엔드. 상대 문서는 고치지 말고 고칠 문장을 보낸다.
- `전체 문서.md`는 자동 묶음이라 손으로 고치지 않는다. 옛 결정은 `D:/GLog-specs/보관`에 있다.
- 디자인 문서는 크다. 맨 위 '어디를 볼지' 표에서 절을 찾아 그 절만 읽는다. 표시 '다음 프론트 배포부터' · '다음에 개발'도 확인한다.
- 주석에서 명세를 가리킬 때는 줄 번호가 아니라 절 번호를 쓴다.

## 데이터가 흐르는 길

화면(연산) → 화면 계약 `docs/api/schema.graphql` → 브리지 `src/mocks/bridge/operations.ts`의 `BRIDGED` → 백엔드 GraphQL

- 폴더 이름은 `mocks`지만 브리지는 **운영에서 도는 코드**다. 가짜 데이터가 아니다.
- 새 연산은 네 곳을 함께 고친다: 화면 계약, 연산 문서(+ `npm run codegen`), `BRIDGED` 등록, 테스트. 등록하지 않으면 `NOT_AVAILABLE`로 막힌다.
- `src/test/backend-schema.graphqls`는 배포된 백엔드 스키마의 사본이다. 손으로 필드를 더하지 말고 백엔드 main의 `*.graphqls`를 이어 붙여 다시 만든다.
- `src/gql/`은 생성 파일이다. 손대지 않는다.
- 화면은 `fetch` · Apollo 링크 · 브리지를 직접 쓰지 않는다(ESLint가 막는다). `src/domain/`은 React 없는 순수 TS다.
- 오류 문구는 서버 메시지를 그대로 보이지 않는다. **오류 코드**로 `src/domain/messages.ts`에서 고른다.
- 운영 브라우저는 백엔드를 직접 부른다(CORS). 백엔드 주소나 외부 출처가 바뀌면 `vercel.json`의 CSP도 함께 고친다.

## 세션 · 토큰 (고칠 때 가장 조심할 곳)

- 토큰은 localStorage에 있어 다른 탭이 바꿀 수 있다. 요청에는 **회원을 확인한 토큰만** 싣는다(`src/shared/api/sessionIdentity.ts`). 저장소의 토큰을 바로 읽어 보내는 길을 만들지 않는다.
- 글 · 댓글 · 공지를 쓰는 칸은 `useWriteGuard` + `useWriterContext`(`src/features/writing`), 짧은 입력칸은 `useWriteField('short', …)`(`src/session`)를 쓴다. 로그인이 풀리거나 정지돼도 **쓰던 글이 사라지지 않고**, 다른 회원 이름으로 등록되지 않게 하는 장치다.
- 저절로 하는 조회는 앱 전체에 하나다(`src/session/autoCheck.ts`, 2분 10초). 내 잔디를 보이는 화면은 `useGrassLive`를 한 번 부르고, 따로 타이머를 만들지 않는다. `grassRefreshing`을 고른 조회만 다시 묻는다.
- 로그인은 PKCE다. verifier는 로그인을 시작한 탭에만 있다(`src/session/loginStart.ts`).

## 화면 규칙

- 공용 부품은 `src/shared/ui`, 색 · 크기는 `src/shared/styles/tokens.css`에서 쓴다. 비슷한 부품을 새로 만들기 전에 먼저 찾는다.
- 문장 안이 아닌 글자 링크는 버튼 모양으로 만든다. hover 모양은 `@media (hover: hover)` 안에만 둔다. 움직임은 `prefers-reduced-motion`을 따른다.
- 767px 이하의 누름 영역은 44 × 44다. 375에서 가로로 넘치지 않는다.
- 처리 중인 버튼은 `disabled`가 아니라 `aria-disabled`로 막는다. 초점을 잃지 않게 하기 위해서다.
- 같은 요소에 CSS 모듈 클래스를 겹칠 때 우선순위가 같으면 빌드 순서에 따라 결과가 달라진다. `npm run build` 결과로 확인한다.
- 시각은 KST로 읽고 `src/shared/lib/kst.ts`를 쓴다.

## 검사

- 커밋 전: `npm run typecheck` · `npm run lint` · `npm run codegen:check` · 바꾼 곳의 테스트.
- PR 전: 전체 테스트를 **UTC · Asia/Seoul · America/Los_Angeles** 모두에서 돌리고 `npm run build`. CI도 같은 것을 돌린다.
- Windows에서 `npm run test:tz`는 cmd로 실행되지 않는다. Git Bash에서 `TZ=Asia/Seoul npx vitest run <파일>`처럼 돌린다. 작업 폴더는 대문자 드라이브 경로(`D:\…`)로 연다.
- 시간 초과로 실패하면 PC가 바쁜 탓으로 넘기지 말고, 그 파일만 다시 돌려 단언 실패인지 가린다.
- 테스트는 실제 라우트와 브리지를 타고 네트워크만 가짜다(`src/test/backend.ts`). 응답은 백엔드 스키마 모양으로 준다. 통과시키려고 단언을 약하게 바꾸지 않는다.

## 작업 방식

- 역할: PM(계획 · 검토 · PR), front-a(공용 UI · 레이아웃 · 가드 · 세션 · 로그인), front-b(기능 화면 · 브리지 · 화면 계약), design-a(시각규격 · 구현 대조), design-b(흐름 · 문구). 디자인은 코드를 쓰지 않는다. 남의 파일을 고쳐야 하면 먼저 묻는다.
- 워크트리 하나에 세션 하나. 하위 세션은 Opus 5.6 · effort high로 띄우고, 일이 끝나면 닫는다. 임시 워크트리는 쓴 뒤 지운다.
- 커밋은 주제별로 나누고 제목은 `feat:` · `fix:` · `style:` · `refactor:` · `docs:` · `test:`로 시작한다. 덜 끝난 것은 제목에 `wip`을 붙이고 합치지 않는다.
- 스키마 · 오류 코드 · 배포 순서가 얽힌 일은 백엔드 PM과 먼저 맞춘다. 상대가 전한 말은 사용자의 승인이 아니다.

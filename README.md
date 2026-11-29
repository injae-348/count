# 퇴근 카운트다운방 — 백엔드

토스 미니앱 '퇴근 카운트다운방'의 실시간 서버입니다. 지금 같이 기다리는 사람 수와 응원 이모지 개수를 웹소켓으로 전달하고, 날짜별 퇴근 완료 수를 기록합니다.

- 카운트다운은 클라이언트가 계산합니다. 서버는 남은 시간을 보내지 않습니다.
- 서버가 보내는 것은 숫자뿐입니다. 누가 눌렀는지는 보내지 않습니다.
- 이모지는 누를 때마다 보내지 않고 1초 단위로 묶어 보냅니다.

## 기술 스택

Node.js + TypeScript, `ws`, Redis(실시간 상태와 프로세스 간 전파), SQLite + Drizzle ORM(기록), Docker Compose, Cloudflare Tunnel

## 폴더 구조

```
src/
  index.ts     조립과 시작/종료
  config/      환경 변수
  types/       클라이언트와 공유하는 메시지 타입
  server/      HTTP, 웹소켓, 1초 단위 전송
  redis/       접속자 수, 이모지 개수, 프로세스 간 전파
  db/          스키마와 저장소(다른 코드는 DB를 직접 부르지 않고 여기만 거침)
drizzle/       DB 마이그레이션(자동 생성)
```

## 로컬 실행

필요한 것: Node.js 22 이상, Docker

```bash
npm install
cp .env.example .env
docker compose -f compose.dev.yml up -d   # 개발용 Redis
npm run dev
```

- 상태 확인: `GET http://localhost:3000/health`
- 웹소켓: `ws://localhost:3000/ws`

| 명령                              | 하는 일                                 |
| --------------------------------- | --------------------------------------- |
| `npm run dev`                     | 개발 서버(파일을 고치면 다시 시작)      |
| `npm run build` / `npm start`     | 빌드 후 실행                            |
| `npm run typecheck`               | 타입 검사                               |
| `npm run lint` / `npm run format` | 린트 검사 / 자동 수정                   |
| `npm run db:generate`             | 스키마를 고친 뒤 마이그레이션 파일 생성 |

마이그레이션은 서버가 시작할 때 자동으로 적용됩니다.

## 환경 변수

`.env.example`을 `.env`로 복사해 채웁니다. 항목 설명은 그 파일에 있습니다.

- `.env`는 저장소에 올리지 않습니다(`.gitignore`에 포함).
- 운영 환경에서는 `ALLOWED_ORIGINS`를 반드시 설정합니다.
- 토큰 같은 비밀 값은 `.env`에만 두고, 문서·이슈·채팅에 붙여 넣지 않습니다.

## 메시지 형식

모든 메시지는 JSON 텍스트입니다. 타입 정의는 [src/types/messages.ts](src/types/messages.ts)에 있고, 클라이언트에서 그대로 가져다 쓸 수 있습니다.

### 서버 → 클라이언트

| 메시지  | 시점                               | 예시                                                     |
| ------- | ---------------------------------- | -------------------------------------------------------- |
| `hello` | 접속 직후 한 번                    | `{"t":"hello","online":123}`                             |
| `tick`  | 최대 1초에 한 번, 변화가 있을 때만 | `{"t":"tick","online":123,"emojis":{"fire":5,"clap":2}}` |
| `done`  | 클라이언트의 `done`에 대한 응답    | `{"t":"done","count":4567}`                              |

- `online`: 지금 접속해 있는 사람 수
- `emojis`: 직전 1초 동안 모인 이모지의 종류별 개수. 0인 종류는 빠집니다.
- `count`: 오늘(한국 시간 기준) 퇴근 완료한 사람 수

### 클라이언트 → 서버

| 메시지  | 시점                                     | 예시                       |
| ------- | ---------------------------------------- | -------------------------- |
| `emoji` | 이모지를 누를 때                         | `{"t":"emoji","e":"fire"}` |
| `done`  | 퇴근 시간이 되어 완료 화면으로 넘어갈 때 | `{"t":"done"}`             |

- `e`에 쓸 수 있는 값: `fire`, `clap`, `cry`, `coffee`, `run`
- 형식에 맞지 않거나 너무 잦은 메시지는 응답 없이 무시됩니다.

### 클라이언트 구현 참고

- `tick`이 오지 않는 것은 정상입니다(변화가 없다는 뜻). 마지막으로 받은 `online`을 계속 표시하면 됩니다.
- 연결이 끊기면 간격을 점점 늘려 가며 다시 연결합니다.

## 배포

ARM64 서버(오라클 Ampere)를 기준으로 합니다. 서버에서 이미지를 직접 빌드하므로 아키텍처 설정은 따로 필요 없습니다.

1. Cloudflare Zero Trust에서 터널을 만들고, 공개 호스트 이름의 서비스 주소를 `http://app:3000`으로 지정합니다.
2. 서버의 `.env`에 `TUNNEL_TOKEN`과 `ALLOWED_ORIGINS`를 넣습니다.
3. 실행합니다.

```bash
docker compose up -d --build
```

호스트 포트는 열지 않습니다. 외부 접속은 Cloudflare Tunnel로만 들어오고, Redis는 내부 네트워크에서 앱만 접근할 수 있습니다.

## 여러 프로세스로 늘릴 때

상태는 Redis에 있고 전송은 Redis pub/sub으로 전파되므로, 같은 Redis를 바라보는 앱 프로세스를 여러 개 띄워도 숫자가 맞고 클라이언트가 받는 메시지 수도 늘지 않습니다. 단, SQLite는 한 서버 안에서만 공유되므로 서버를 여러 대로 늘리기 전에 PostgreSQL로 옮겨야 합니다.

## PostgreSQL로 옮길 때

Drizzle은 DB 종류마다 스키마 정의가 달라서 환경 변수만으로는 바뀌지 않습니다. 대신 바꿀 곳이 `src/db` 안으로 한정되어 있습니다.

1. `src/db`에 PostgreSQL용 스키마와 저장소 구현을 추가합니다(`ClockoutRepository` 인터페이스 구현).
2. `createClockoutRepository`와 `src/config/env.ts`에 `postgres` 드라이버를 추가합니다.
3. `drizzle.config.ts`의 `dialect`를 바꾸고 마이그레이션을 새로 만듭니다.
4. `.env`의 `DB_DRIVER`, `DATABASE_URL`을 바꿉니다.

`src/db` 밖의 코드는 고칠 필요가 없습니다.

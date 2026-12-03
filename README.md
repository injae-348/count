# 퇴근 카운트다운방 — 백엔드

토스 미니앱 '퇴근 카운트다운방'의 실시간 서버입니다. 지금 같이 기다리는 사람 수와 응원 이모지 개수를 웹소켓으로 전달하고, 날짜별 퇴근 완료 수를 기록합니다.

- 방은 권역 단위입니다. 사용자가 시도를 고르면 그 시도가 속한 권역 방에 들어가고, 권역 숫자와 전국 숫자를 함께 봅니다.
- 날짜와 권역별로 퇴근 수, 응원 수(종류별), 방문 수, 최대 동시 접속을 기록합니다.
- 퇴근은 사용자가 실제로 나갈 때 직접 도장을 찍습니다. 목표 시간이 지나도 자동으로 끝나지 않습니다.
- 개인의 퇴근 기록(날짜, 시각, 목표와의 차이)은 서버에 올리지 않고 기기에만 저장합니다.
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
  metrics/     Prometheus 지표
  db/          스키마와 저장소(다른 코드는 DB를 직접 부르지 않고 여기만 거침)
drizzle/       DB 마이그레이션(자동 생성)
loadtest/      k6 부하 테스트 시나리오
web/           화면(React + Vite)
monitoring/    모니터링 서버 구성(Prometheus, Grafana)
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

## 화면(web)

`web/` 폴더에 React + Vite로 만든 화면이 있습니다. 메시지 타입은 서버의 `src/types`를 그대로 가져다 씁니다.

디자인은 두 가지이고, 화면 위쪽 토글로 바로 오갑니다. 처음에는 기기의 다크 모드 설정을 따릅니다.

- 라이트 모드: 밝은 바탕에 카드로 남은 시간, 같이 기다리는 사람 수, 방금 도착한 응원을 보여 줍니다.
- 다크 모드: 위쪽 스크린에 남은 시간을, 아래 객석에 같이 기다리는 사람을 보여 줍니다.

두 디자인은 같은 값을 받아 보여 주는 방식만 다릅니다(`web/src/designs`). 연결과 계산은 공통입니다.

서버와 Redis를 먼저 띄운 뒤(위 "로컬 실행") 다른 터미널에서 실행합니다.

```bash
npm --prefix web install
npm --prefix web run dev
```

브라우저에서 `http://localhost:5173`을 엽니다.

- 접속할 웹소켓 주소는 `VITE_WS_URL` 환경 변수로 바꿉니다. 지정하지 않으면 같은 호스트의 3000번 포트로 붙습니다.
- 퇴근 시간, 고른 모드, 오늘 퇴근 완료 여부는 기기(localStorage)에만 저장합니다.
- 개인의 퇴근 기록은 기기에만 저장합니다. "내 기록" 화면에서 최근 석 달을 잔디로 보고, 파일이나 백업 코드로 내보내 다른 기기에서 가져올 수 있습니다. 가져올 때 같은 날짜가 이미 있으면 그 기기의 기록을 그대로 둡니다.
- 토스 미니앱 SDK 연동은 아직 들어 있지 않습니다.

## 환경 변수

`.env.example`을 `.env`로 복사해 채웁니다. 항목 설명은 그 파일에 있습니다.

- `.env`는 저장소에 올리지 않습니다(`.gitignore`에 포함).
- 운영 환경에서는 `ALLOWED_ORIGINS`를 반드시 설정합니다.
- 토큰 같은 비밀 값은 `.env`에만 두고, 문서·이슈·채팅에 붙여 넣지 않습니다.

## 메시지 형식

모든 메시지는 JSON 텍스트입니다. 타입 정의는 [src/types/messages.ts](src/types/messages.ts)에 있고, 클라이언트에서 그대로 가져다 쓸 수 있습니다.

### 접속

웹소켓 주소에 고른 시도를 붙입니다. 서버는 그 시도가 속한 권역을 방으로 씁니다.

```text
wss://<서버 주소>/ws?sido=seoul
```

쓸 수 있는 시도와 권역 묶음은 [src/types/regions.ts](src/types/regions.ts) 한 곳에서 관리합니다. 시도를 붙이지 않거나 목록에 없는 값을 붙이면 접속이 거절됩니다.

### 방마다 몇 명이 있는지 미리 보기

방에 들어가기 전(지역을 고르는 화면)에는 HTTP로 권역별 숫자를 읽습니다.

```text
GET https://<서버 주소>/rooms
```

응답은 `{"regions":{"seoul":{...},...},"all":{...}}` 모양이고, 각 값은 아래 `here`, `all`과 같은 모양입니다. 허용한 화면 주소에서만 브라우저가 읽을 수 있습니다.

### 서버 → 클라이언트

| 메시지  | 시점                               | 예시                                                                 |
| ------- | ---------------------------------- | -------------------------------------------------------------------- |
| `hello` | 접속 직후 한 번                    | `{"t":"hello","region":"seoul","here":{...},"all":{...}}`            |
| `tick`  | 최대 1초에 한 번, 변화가 있을 때만 | `{"t":"tick","here":{...},"all":{...},"emojis":{"fire":5,"clap":2}}` |
| `done`  | 클라이언트의 `done`에 대한 응답    | `{"t":"done","here":123}`                                            |

`here`는 내 권역, `all`은 전국 합계이고 둘 다 같은 모양입니다.

```json
{ "online": 123, "doneToday": 45, "onTimeToday": 30, "cheersToday": 6789 }
```

- `online`: 지금 접속해 있는 사람 수
- `doneToday`: 오늘(한국 시간 기준) 퇴근 도장을 찍은 사람 수
- `onTimeToday`: 그중 칼퇴한 사람 수
- `cheersToday`: 오늘 보낸 응원 수(모든 종류 합계)
- `region`: 들어간 방(권역)
- `emojis`: 내 권역에서 직전 1초 동안 모인 응원의 종류별 개수. 0인 종류는 빠집니다.
- `done`의 `here`: 내 권역에서 오늘 몇 번째로 도장을 찍었는지

### 클라이언트 → 서버

| 메시지  | 시점                         | 예시                       |
| ------- | ---------------------------- | -------------------------- |
| `emoji` | 응원을 누를 때               | `{"t":"emoji","e":"fire"}` |
| `done`  | 사용자가 퇴근 도장을 찍을 때 | `{"t":"done","late":7}`    |

- `e`에 쓸 수 있는 값: `fire`, `clap`, `cry`, `coffee`, `run`
- `late`: 목표 퇴근 시간과의 차이(분). 늦었으면 양수, 일찍 나왔으면 음수입니다. 서버는 이 숫자만 받고, 누구의 도장인지는 받지 않습니다.
- 형식에 맞지 않거나 너무 잦은 메시지는 응답 없이 무시됩니다.

### 클라이언트 구현 참고

- `tick`이 오지 않는 것은 정상입니다(변화가 없다는 뜻). 마지막으로 받은 숫자를 계속 표시하면 됩니다.
- 연결이 끊기면 간격을 점점 늘려 가며 다시 연결합니다.

## 지표(Prometheus)

앱은 Prometheus 형식의 지표를 `/metrics`로 내보냅니다. 앱 포트와 다른 전용 포트(`METRICS_PORT`, 기본 9100)를 쓰기 때문에 Cloudflare Tunnel로 공개되는 주소에서는 보이지 않습니다.

```bash
curl http://localhost:9100/metrics
```

담는 내용은 개수와 시간뿐입니다.

- 연결: 현재 연결 수, 받아들인 연결 누계, 거절한 연결 누계
- 메시지: 처리 결과별 수신 누계, 퇴근 완료 누계
- 방 상태: 전체 접속자 수
- 1초 전송: 발행·전달 횟수, 실패 횟수, 처리 시간
- Node.js 기본 지표: CPU, 메모리, 이벤트 루프 지연, GC

지표는 프로세스별 값입니다. 앱 프로세스가 여러 개면 Prometheus에서 합쳐서 봅니다(전체 접속자 수는 모든 프로세스가 같은 값을 가지므로 합치지 않습니다).

### 다른 서버의 Prometheus에서 가져갈 때

기본 구성은 지표 포트도 호스트에 열지 않습니다. 다른 서버에서 가져가야 하면 `compose.metrics.yml`을 함께 씁니다.

```bash
docker compose -f docker-compose.yml -f compose.metrics.yml up -d
```

- `.env`의 `METRICS_BIND`에 서버의 사설망 주소를 넣습니다. 공인 주소로는 열지 않습니다.
- 방화벽에서 이 포트는 모니터링 서버만 접근할 수 있게 제한합니다.

Prometheus 설정 예:

```yaml
scrape_configs:
  - job_name: get-off-work
    static_configs:
      - targets: ["<앱 서버 사설 주소>:9100"]
```

### 모니터링 서버

`monitoring/` 폴더에 Prometheus와 Grafana를 한 번에 띄우는 구성이 있습니다. 앱 서버와 같은 사설망에 있는 다른 서버에서 씁니다.

```bash
cd monitoring
cp .env.example .env
cp targets.example.json targets.json
docker compose up -d
```

- `.env`에 Grafana 관리자 비밀번호와 이 서버용 터널 토큰을 넣습니다. 앱 서버와는 다른 터널을 씁니다.
- `targets.json`에 앱 서버의 사설 주소와 지표 포트를 넣습니다. 이 파일은 저장소에 올라가지 않습니다.
- 호스트 포트는 열지 않습니다. Grafana는 터널로만 들어오고, Prometheus는 밖에서 닿을 수 없습니다.
- Cloudflare 쪽에서 Grafana 주소의 서비스를 `http://grafana:3000`으로 지정하고, 접근 제어(Cloudflare Access)를 함께 거는 것을 권합니다.
- "퇴근 카운트다운방" 대시보드가 자동으로 등록됩니다. 접속자 수, 연결과 메시지 처리량, 1초 전송 처리 시간, 이벤트 루프 지연, CPU와 메모리를 봅니다.

## 부하 테스트

[k6](https://k6.io)로 "여러 명이 한 방에 접속해 기다리면서 가끔 이모지를 누르는" 상황을 만듭니다. 시나리오는 [loadtest/room.js](loadtest/room.js)에 있습니다.

```bash
k6 run -e WS_URL=ws://localhost:3000/ws -e VUS=100 loadtest/room.js
```

k6를 설치하지 않았다면 Docker로도 돌릴 수 있습니다.

```bash
docker run --rm -v "$PWD/loadtest":/lt:ro grafana/k6 run -e WS_URL=ws://host.docker.internal:3000/ws -e VUS=100 /lt/room.js
```

| 설정(`-e`)      | 기본값                   | 뜻                                                 |
| --------------- | ------------------------ | -------------------------------------------------- |
| `WS_URL`        | `ws://localhost:3000/ws` | 접속할 주소                                        |
| `VUS`           | `100`                    | 동시 접속자 수                                     |
| `RAMP`          | `30s`                    | 목표 인원까지 늘리는 시간                          |
| `HOLD`          | `1m`                     | 목표 인원을 유지하는 시간                          |
| `SESSION_S`     | `30`                     | 한 사람이 머무는 시간(초)                          |
| `EMOJI_EVERY_S` | `3`                      | 한 사람이 이모지를 누르는 평균 간격(초)            |
| `DONE_RATIO`    | `0`                      | 나갈 때 퇴근 완료를 보내는 비율(0~1)               |
| `ORIGIN`        | 없음                     | 서버에 `ALLOWED_ORIGINS`를 설정했을 때 보낼 Origin |

결과에서 볼 지표:

- `room_connect_ok`: 접속 성공률
- `room_dropped_early`: 서버 쪽에서 먼저 끊긴 비율
- `room_hello_ms`: 접속부터 첫 메시지까지 걸린 시간
- `room_tick_gap_ms`: 연속한 `tick` 사이 간격. 1초 근처여야 정상입니다.
- `room_done_ms`: 퇴근 완료 응답 시간

주의할 점:

- 부하 테스트는 서버 내부망에서 돌립니다. Cloudflare Tunnel을 거쳐 돌리지 않습니다.
- 다른 서버에서 돌릴 때는 앱 서버에서 `compose.loadtest.yml`을 함께 써서 앱 포트를 사설 주소(`.env`의 `APP_BIND`)로만 엽니다. 테스트가 끝나면 이 파일 없이 다시 올려 포트를 닫습니다.
- 서버에 `ALLOWED_ORIGINS`를 설정했다면 `-e ORIGIN=...`으로 허용된 주소 하나를 함께 줍니다.
- `DONE_RATIO`를 0보다 크게 주면 그날의 퇴근 완료 수에 테스트 숫자가 섞입니다. 운영 DB에는 쓰지 않습니다.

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

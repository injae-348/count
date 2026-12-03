import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Snapshot } from './stats.js';

export interface HttpDeps {
  /** 의존 서비스가 모두 정상이면 통과, 아니면 throw. */
  check(): Promise<void>;
  /** 권역별 숫자와 전국 합계. 방을 고르는 화면에서 쓴다. */
  snapshot(): Promise<Snapshot>;
  /** 비어 있으면 모든 Origin에 응답을 허용한다(로컬 개발용). */
  allowedOrigins: readonly string[];
}

/**
 * HTTP 엔드포인트:
 *  - GET /health  상태 확인. 내부 상태는 응답에 싣지 않는다.
 *  - GET /rooms   권역별 숫자. 방에 들어가기 전에 화면이 읽는다. 개수만 담는다.
 */
export function createHttpServer(deps: HttpDeps): Server {
  return createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];

    if (req.method === 'GET' && path === '/health') {
      deps.check().then(
        () => send(res, 200, '{"status":"ok"}'),
        (error) => {
          console.error('[health] 실패', error);
          send(res, 503, '{"status":"unavailable"}');
        },
      );
      return;
    }

    if (req.method === 'GET' && path === '/rooms') {
      const cors = corsHeaders(req, deps.allowedOrigins);
      deps.snapshot().then(
        (snapshot) => send(res, 200, JSON.stringify(snapshot), cors),
        (error) => {
          console.error('[rooms] 실패', error);
          send(res, 503, '{"status":"unavailable"}', cors);
        },
      );
      return;
    }

    send(res, 404, '{"status":"not_found"}');
  });
}

/** 허용한 화면 주소에서만 브라우저가 응답을 읽을 수 있게 한다. */
function corsHeaders(
  req: IncomingMessage,
  allowedOrigins: readonly string[],
): Record<string, string> {
  if (allowedOrigins.length === 0) return { 'access-control-allow-origin': '*' };
  const origin = req.headers.origin;
  return typeof origin === 'string' && allowedOrigins.includes(origin)
    ? { 'access-control-allow-origin': origin, vary: 'Origin' }
    : {};
}

function send(
  res: ServerResponse,
  status: number,
  body: string,
  extra: Record<string, string> = {},
): void {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(body);
}

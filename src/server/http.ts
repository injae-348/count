import { createServer, type Server } from 'node:http';

export interface HealthDeps {
  /** 의존 서비스가 모두 정상이면 통과, 아니면 throw. */
  check(): Promise<void>;
}

/** HTTP 엔드포인트는 /health 하나뿐이다. 내부 상태는 응답에 싣지 않는다. */
export function createHttpServer(health: HealthDeps): Server {
  return createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && path === '/health') {
      health.check().then(
        () => send(res, 200, '{"status":"ok"}'),
        (error) => {
          console.error('[health] 실패', error);
          send(res, 503, '{"status":"unavailable"}');
        },
      );
      return;
    }
    send(res, 404, '{"status":"not_found"}');
  });
}

function send(res: import('node:http').ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

import { createServer, type Server } from 'node:http';
import { Counter, collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';

// 지표는 프로세스별 값이다. 프로세스를 여러 개 띄우면 Prometheus에서 합친다.
// 누가 무엇을 했는지는 담지 않는다. 전부 개수와 시간뿐이다.

const registry = new Registry();
collectDefaultMetrics({ register: registry }); // CPU, 메모리, 이벤트 루프 지연, GC

export const metrics = {
  /** 이 프로세스에 지금 붙어 있는 웹소켓 수. */
  connections: new Gauge({
    name: 'room_ws_connections',
    help: '이 프로세스에 연결된 웹소켓 수',
    registers: [registry],
  }),
  connectionsOpened: new Counter({
    name: 'room_ws_connections_opened_total',
    help: '받아들인 웹소켓 연결 누계',
    registers: [registry],
  }),
  upgradesRejected: new Counter({
    name: 'room_ws_upgrades_rejected_total',
    help: '거절한 웹소켓 연결 요청 누계',
    registers: [registry],
  }),
  /** result: emoji | done | invalid | rate_limited */
  messages: new Counter({
    name: 'room_ws_messages_total',
    help: '클라이언트가 보낸 메시지 누계(처리 결과별)',
    labelNames: ['result'] as const,
    registers: [registry],
  }),
  clockouts: new Counter({
    name: 'room_clockouts_total',
    help: '기록한 퇴근 완료 누계',
    registers: [registry],
  }),
  /** 전체 접속자 수(마지막으로 전파된 값). 모든 프로세스가 같은 값을 가진다. */
  online: new Gauge({
    name: 'room_online',
    help: '전체 접속자 수(마지막으로 전파된 값)',
    registers: [registry],
  }),
  regionOnline: new Gauge({
    name: 'room_region_online',
    help: '권역별 접속자 수(마지막으로 전파된 값)',
    labelNames: ['region'] as const,
    registers: [registry],
  }),
  ticksPublished: new Counter({
    name: 'room_ticks_published_total',
    help: '이 프로세스가 리더로서 발행한 틱 누계',
    registers: [registry],
  }),
  ticksBroadcast: new Counter({
    name: 'room_ticks_broadcast_total',
    help: '이 프로세스가 자기 클라이언트에 전달한 틱 누계',
    registers: [registry],
  }),
  tickFailures: new Counter({
    name: 'room_tick_failures_total',
    help: '실패한 틱 누계',
    registers: [registry],
  }),
  tickDuration: new Histogram({
    name: 'room_tick_duration_seconds',
    help: '틱 한 번을 처리하는 데 걸린 시간(Redis 왕복 포함)',
    buckets: [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
    registers: [registry],
  }),
};

/**
 * 지표 전용 HTTP 서버. 앱 포트와 분리해서, 터널로 공개되는 포트에는 지표가 나가지 않게 한다.
 */
export function createMetricsServer(): Server {
  return createServer((req, res) => {
    if (req.method !== 'GET' || (req.url ?? '').split('?')[0] !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    registry.metrics().then(
      (body) => {
        res.writeHead(200, { 'content-type': registry.contentType, 'cache-control': 'no-store' });
        res.end(body);
      },
      (error) => {
        console.error('[metrics] 수집 실패', error);
        res.writeHead(500).end();
      },
    );
  });
}

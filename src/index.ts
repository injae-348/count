import { randomUUID } from 'node:crypto';
import { config } from './config/env.js';
import { createStatsRepository, todayKst } from './db/statsRepository.js';
import { createMetricsServer, metrics } from './metrics/index.js';
import { Bus } from './redis/bus.js';
import { createRedis } from './redis/client.js';
import { PendingCounters } from './redis/counters.js';
import { Presence } from './redis/presence.js';
import { createHttpServer } from './server/http.js';
import { buildSnapshot, type Snapshot, type TickBroadcast } from './server/stats.js';
import { startTicker } from './server/ticker.js';
import { attachWebSocket } from './server/ws.js';
import { REGION_IDS } from './types/regions.js';

const instanceId = randomUUID();

const redis = createRedis(config.redisUrl, 'main');
const redisSub = createRedis(config.redisUrl, 'sub');
const stats = createStatsRepository(config);

const presence = new Presence(redis, instanceId);
const counters = new PendingCounters(redis);
const bus = new Bus(redis, redisSub, instanceId);

// 마지막으로 전파된 숫자들. 새 접속자의 hello에 쓴다.
let last: Snapshot | null = null;

/** 권역별 숫자. 틱으로 받은 최신 값을 쓰고, 아직 없으면 직접 계산한다. */
async function snapshot(): Promise<Snapshot> {
  if (!last) {
    const fresh = await buildSnapshot(await presence.totals(), stats, todayKst());
    last ??= fresh;
  }
  return last;
}

const server = createHttpServer({
  async check() {
    await Promise.all([redis.ping(), stats.ping()]);
  },
  snapshot,
  allowedOrigins: config.allowedOrigins,
});

const hub = attachWebSocket(server, {
  presence,
  counters,
  stats,
  allowedOrigins: config.allowedOrigins,
  snapshot,
});

await presence.start();
await bus.onTick((payload) => {
  let tick: TickBroadcast;
  try {
    tick = JSON.parse(payload) as TickBroadcast;
  } catch {
    return;
  }
  last = { regions: tick.regions, all: tick.all };
  metrics.online.set(tick.all.online);
  for (const region of REGION_IDS) {
    metrics.regionOnline.set({ region }, tick.regions[region].online);
  }
  metrics.ticksBroadcast.inc();
  hub.broadcast(tick);
});
const ticker = startTicker({ bus, counters, presence, stats });

server.listen(config.port, config.host, () => {
  console.log(`[server] ${config.host}:${config.port} 에서 대기 중`);
});

// 지표는 앱과 다른 포트로만 내보낸다(외부에 공개하지 않는 포트).
const metricsServer = createMetricsServer();
metricsServer.listen(config.metricsPort, config.host, () => {
  console.log(`[metrics] ${config.host}:${config.metricsPort} 에서 대기 중`);
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] ${signal} 수신, 종료합니다`);
  const forceExit = setTimeout(() => process.exit(1), 10_000);
  forceExit.unref();
  try {
    ticker.stop();
    await hub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    metricsServer.close();
    await counters.flushLocal();
    await presence.stop();
    await stats.close();
    redisSub.disconnect();
    await redis.quit();
  } catch (error) {
    console.error('[server] 종료 중 오류', error);
    process.exitCode = 1;
  }
  process.exit();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

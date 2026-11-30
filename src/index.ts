import { randomUUID } from 'node:crypto';
import { config } from './config/env.js';
import { createClockoutRepository, todayKst } from './db/clockoutRepository.js';
import { createMetricsServer, metrics } from './metrics/index.js';
import { Bus } from './redis/bus.js';
import { createRedis } from './redis/client.js';
import { EmojiStore } from './redis/emoji.js';
import { Presence } from './redis/presence.js';
import { createHttpServer } from './server/http.js';
import { startTicker } from './server/ticker.js';
import { attachWebSocket } from './server/ws.js';
import type { ServerTickMessage } from './types/messages.js';

const instanceId = randomUUID();

const redis = createRedis(config.redisUrl, 'main');
const redisSub = createRedis(config.redisUrl, 'sub');
const clockouts = createClockoutRepository(config);

const presence = new Presence(redis, instanceId);
const emojis = new EmojiStore(redis);
const bus = new Bus(redis, redisSub, instanceId);

// 마지막으로 전파된 숫자들. 새 접속자의 hello에 쓴다.
let last: { online: number; doneToday: number } | null = null;

const server = createHttpServer({
  async check() {
    await Promise.all([redis.ping(), clockouts.ping()]);
  },
});

const hub = attachWebSocket(server, {
  presence,
  emojis,
  clockouts,
  allowedOrigins: config.allowedOrigins,
  async snapshot() {
    if (!last) {
      const [online, doneToday] = await Promise.all([
        presence.total(),
        clockouts.getCount(todayKst()),
      ]);
      last ??= { online, doneToday };
    }
    return last;
  },
});

await presence.start();
await bus.onTick((payload) => {
  try {
    const tick = JSON.parse(payload) as ServerTickMessage;
    last = { online: tick.online, doneToday: tick.doneToday };
  } catch {
    return;
  }
  metrics.online.set(last.online);
  metrics.ticksBroadcast.inc();
  hub.broadcast(payload);
});
const ticker = startTicker({ bus, emojis, presence, clockouts });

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
    await emojis.flushLocal();
    await presence.stop();
    await clockouts.close();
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
